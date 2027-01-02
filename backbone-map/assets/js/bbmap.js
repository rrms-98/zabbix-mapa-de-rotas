'use strict';

/* Mapa de rotas: desenho, importação de KMZ/KML, vínculo com portas e estado ao vivo. */
(function () {
	const LINE = 0, POINT = 1, AREA = 2, SERVICE = 3;
	const kindOf = ({info}) => BbService.KINDS[info?.kind] ? info.kind : 'l2vc';
	const STATES = {
		ok: {color: '#2e9e4f', label: 'No ar'},
		high: {color: '#e0a100', label: 'Uso alto ou alerta'},
		down: {color: '#e02f2f', label: 'Caída'},
		unknown: {color: '#8a8f94', label: 'Sem dado'}
	};
	// Fotos da Esri vão até o zoom 17 no interior; acima disso ela devolve um aviso no lugar da imagem.
	const esri = (path, attribution) => ({native: 17, attribution, url: `https://server.arcgisonline.com/ArcGIS/rest/services/${path}/MapServer/tile/{z}/{y}/{x}`});
	const SATELLITE = esri('World_Imagery', 'Imagens &copy; Esri, Maxar, Earthstar Geographics');
	// Sem "tiles", usa o mapa configurado no Zabbix, com ou sem filtro de cor. "vector" é desenhado no navegador;
	// se não der, entra o mapa de "backup".
	const BASES = {
		streets: {label: 'Ruas', back: '#f2efe9'},
		soft: {label: 'Ruas suave', back: '#f8f4f0', vector: 'liberty', backup: 'streets'},
		clean: {label: 'Cinza claro', back: '#f2f3f0', vector: 'positron', backup: 'light'},
		night: {label: 'Azul noite', back: '#45516e', dark: true, vector: 'fiord', backup: 'dark', colors: {
			// O estilo original quase esconde as estradas e as cidades pequenas.
			highway_major_subtle: 'hsl(222,26%,54%)', highway_major_inner: 'hsl(222,26%,54%)', highway_motorway_subtle: 'hsl(222,32%,62%)', highway_motorway_inner: 'hsl(222,32%,62%)',
			waterway: 'hsl(205,38%,46%)', place_village: 'hsl(195,28%,72%)', place_suburb: 'hsl(195,28%,72%)'
		}},
		light: {label: 'Claro', back: '#f2f2f2', className: 'bb-tiles-light'},
		dark: {label: 'Escuro', back: '#1b1a18', dark: true, className: 'bb-tiles-dark'},
		satellite: {label: 'Satélite', back: '#3b4436', dark: true, tiles: [SATELLITE]},
		hybrid: {label: 'Satélite com nomes', back: '#3b4436', dark: true, tiles: [SATELLITE, esri('Reference/World_Transportation', ''), esri('Reference/World_Boundaries_and_Places', '')]},
		topo: {label: 'Relevo', back: '#dfe8cf', tiles: [{native: 17, url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
			attribution: '&copy; OpenStreetMap, SRTM | &copy; OpenTopoMap (CC-BY-SA)'}]}
	};
	const VECTOR_BY = '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
	const VECTOR_WAIT = 20000; // sem resposta neste tempo, usa o outro mapa
	const VECTOR_RETRY = 600000;
	const FACT_AGE = 1800000; // leitura mais velha do que isto não serve para abrir o rack
	const REFRESH = 30000;
	const FOCUS_TURN = 15000; // tempo em cada rota quando há mais de uma caída
	const FOCUS_IDLE = 20000; // não puxa o mapa de quem mexeu nele há menos que isso
	const TOUR_IDLE = 60000; // o tour espera isto depois que alguém mexe no mapa
	const MAX_HANDLES = 250;

	const el = (tag, props = {}, ...children) => {
		const node = document.createElement(tag);
		for (const [key, value] of Object.entries(props)) {
			if (key === 'class') node.className = value;
			else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
			else if (key in node && key !== 'list') node[key] = value;
			else node.setAttribute(key, value);
		}
		node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
		return node;
	};
	/* Medidor e linha de alerta, iguais no resumo do rack e nos dados da porta. */
	const OF_PART = {fan: 'deste ventilador', card: 'desta placa', battery: 'desta bateria', power: 'desta fonte', rectifier: 'deste retificador', smu: 'desta controladora', feed: 'da distribuição'};
	// Equipamentos sem portas: a aba de peças é uma lista de leituras.
	const ENERGY = ['battery', 'feed', 'rectifier', 'smu'];
	const meter = (title, vital) => el('span', {class: 'bb-over-meter' + (vital?.level === 'down' || vital?.level === 'high' ? ' bb-over-' + vital.level : ''), title: vital?.note || ''}, el('span', {class: 'bb-muted'}, title), el('b', {}, vital ? vital.value : '–'),
		el('span', {class: 'bb-over-bar'}, vital?.share > 0 && el('i', {style: `width:${Math.min(100, vital.share)}%`})));
	const alertRow = (one) => el('span', {class: 'bb-over-alert'}, el('i', {style: 'background:' + one.color}), el('span', {}, one.name), el('span', {class: 'bb-muted'}, 'há ' + span(one.age)));
	const button = (label, onclick, cls = 'btn-alt') => el('button', {type: 'button', class: cls, onclick}, label);
	const km = (m) => m >= 1000 ? (m / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' km' : Math.round(m) + ' m';
	const lengthOf = (parts) => parts.reduce((sum, part) => {
		for (let i = 1; i < part.length; i++) sum += L.latLng(part[i - 1]).distanceTo(part[i]);
		return sum;
	}, 0);
	const ICONS = {
		route: '<circle cx="4" cy="16" r="1.8"/><circle cx="16" cy="4" r="1.8"/><path d="M5.8 16H12a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h6.2"/>',
		pin: '<path d="M10 18s6-5.4 6-10a6 6 0 1 0-12 0c0 4.6 6 10 6 10z"/><circle cx="10" cy="8" r="2"/>',
		import: '<path d="M10 3v9M6.5 8.5 10 12l3.5-3.500M3 13v4h14v-4"/>',
		check: '<path d="M3 5.5 4.5 7 7 4M3 13.5 4.5 15 7 12M10.5 5.500H17M10.5 13.500H17"/>',
		motion: '<path d="M2 10h4M7.5 5l5 5-5 5M13 5l5 5-5 5"/>',
		sound: '<path d="M3 8v4h3l4 3.500v-11L6 8zM13 7.500a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10"/>',
		collapse: '<path d="M10 5l-5 5 5 5M16 5l-5 5 5 5"/>',
		widen: '<path d="M11.5 3H17v5.5M17 3l-6 6M8.5 17H3v-5.5M3 17l6-6"/>',
		shrink: '<path d="M16.5 9H11V3.5M11 9l6-6M3.5 11H9v5.5M9 11l-6 6"/>',
		panel: '<rect x="2.5" y="4" width="15" height="12" rx="1"/><path d="M8 4v12M11.5 8l2 2-2 2"/>',
		focus: '<circle cx="10" cy="10" r="4.5"/><path d="M10 2v3.5M10 14.5V18M2 10h3.5M14.5 10H18"/>',
		lanes: '<path d="M3 16c5 0 4-9 14-9M3 12c4 0 3-8 14-8M6 17c6 0 4-7 11-7"/>',
		mute: '<path d="M3 8v4h3l4 3.5v-11L6 8zM13.5 8l4 4M17.5 8l-4 4"/>',
		report: '<path d="M3 17h14M5.5 14v-4M10 14V4M14.5 14V8"/>',
		fault: '<path d="M2 12h4l2-3M18 8h-4l-2 3M8 3.5l1 2.5M13 3l-1.5 2.5M7 17l1.5-2.5M12 17l-1-2.5"/>',
		optic: '<path d="M3 15a7.500 7.500 0 1 1 14 0zM10 12.500l3-5"/>',
		export: '<path d="M10 12V3M6.5 6.5 10 3l3.5 3.5M3 13v4h14v-4"/>',
		full: '<path d="M3 7.500V3h4.500M12.500 3H17v4.500M17 12.500V17h-4.500M7.500 17H3v-4.500"/>',
		window: '<path d="M7.500 3v4.500H3M17 7.500h-4.500V3M12.500 17v-4.500H17M3 12.500h4.500V17"/>',
		tour: '<circle cx="10" cy="10" r="7.5"/><path d="M8.3 6.8v6.4l5-3.2z"/>',
		prev: '<path d="M14 5l-6 5 6 5zM5.5 5v10"/>',
		next: '<path d="M6 5l6 5-6 5zM14.5 5v10"/>',
		pause: '<path d="M7 5v10M13 5v10"/>',
		play: '<path d="M7 4.5v11l8-5.5z"/>',
		adjust: '<path d="M3 6h7M14 6h3M3 14h3M10 14h7"/><circle cx="12" cy="6" r="2"/><circle cx="8" cy="14" r="2"/>',
		stop: '<path d="M5 5l10 10M15 5 5 15"/>',
		settings: '<circle cx="10" cy="10" r="2.6"/><path d="M10 2.200v2.300M10 15.500v2.300M2.200 10h2.300M15.500 10h2.300M4.500 4.500l1.600 1.600M13.900 13.900l1.600 1.600M15.500 4.500l-1.600 1.600M6.100 13.900l-1.600 1.600"/><circle cx="10" cy="10" r="5.6"/>',
		map: '<path d="M2.500 5.200 7.500 3l5 2.200 5-2.200v11.800l-5 2.200-5-2.200-5 2.200zM7.500 3v11.800M12.500 5.200V17"/>',
		keys: '<circle cx="4.5" cy="5" r="1.5"/><circle cx="4.5" cy="10" r="1.5"/><circle cx="4.5" cy="15" r="1.5"/><path d="M9 5h8M9 10h8M9 15h8"/>',
		services: '<path d="M3 14C5 4 15 4 17 14" stroke-dasharray="3 2.6"/><circle cx="3" cy="15.5" r="1.6"/><circle cx="17" cy="15.5" r="1.6"/>',
		traffic: '<path d="M6 4v12M2.8 12.8 6 16l3.200-3.200M14 16V4M10.800 7.200 14 4l3.200 3.200"/>',
		row: '<path d="M2 3h4v14H2zM8 3h4v14H8zM14 3h4v14h-4zM2 7h4M8 7h4M14 7h4M2 11h4M8 11h4M14 11h4"/>',
		rack: '<path d="M4 2v16M16 2v16M4 5h12v3H4M4 11h12v3H4"/>',
		device: '<rect x="2" y="6.500" width="16" height="7"/><path d="M5 10h.01M8 10h.01M11 10h4"/>',
		eye: '<path d="M2 10s3-5.500 8-5.500S18 10 18 10s-3 5.500-8 5.500S2 10 2 10z"/><circle cx="10" cy="10" r="2.4"/>',
		hidden: '<path d="M3.500 7.500C2.500 8.800 2 10 2 10s3 5.500 8 5.500c1.200 0 2.300-.3 3.200-.8M7.500 4.800A8 8 0 0 1 10 4.500c5 0 8 5.500 8 5.500s-.8 1.500-2.300 3M3.500 3.500l13 13"/>',
		more: '<path d="M4.500 10h.01M10 10h.01M15.500 10h.01" stroke-width="2.600"/>',
		open: '<path d="M7.500 5l5 5-5 5"/>',
		close: '<path d="M5 7.500l5 5 5-5"/>',
		plus: '<path d="M10 4v12M4 10h12"/>',
		shield: '<path d="M10 2.500 16 5v4.500c0 4-2.600 6.700-6 8-3.400-1.300-6-4-6-8V5z"/>',
		door: '<path d="M4 17.500V2.500h8v15M2 17.500h16M12 4.500l4 1.200v11.800M9.300 10h.01"/>',
		doorless: '<path d="M4 17.500v-15h12v15M2 17.500h16"/><path d="M8 8l4 4M12 8l-4 4"/>',
		sides: '<path d="M7 3h6v14H7z"/><path d="M4 5v10M16 5v10" stroke-dasharray="2 2.200"/>',
		sort: '<path d="M9 5h8M9 10h8M9 15h8M4.500 4v12M2.500 6l2-2 2 2M2.500 14l2 2 2-2"/>',
		sensor: '<path d="M8 11.500V4a2 2 0 0 1 4 0v7.500a3.500 3.500 0 1 1-4 0zM10 8v6"/>',
		edit: '<path d="M3 17l.8-3.600L13.500 3.700l2.800 2.800-9.700 9.700zM11.500 5.700l2.800 2.800"/>',
		search: '<circle cx="8.5" cy="8.5" r="5"/><path d="M12.5 12.5 17 17"/>'
	};
	const icon = (name) => {
		const node = el('span', {class: 'bb-svg', 'aria-hidden': 'true'});
		node.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
		return node;
	};
	/* Miniatura de cada mapa de fundo: terra, água, mata, estrada e estrada menor. Desenhada aqui, sem baixar nada. */
	const THUMBS = {
		streets: ['#f2efe9', '#aad3df', '#add19e', '#e892a2', '#ffffff'], soft: ['#f8f4f0', '#a0c8f0', '#d8e8c8', '#ffcc88', '#ffffff'], clean: ['#f2f3f0', '#c2c8ca', '#e6e9e5', '#ffffff', '#ffffff'],
		night: ['#45516e', '#38435c', '#4b5878', '#7c89ae', '#56638a'], light: ['#f2f2f2', '#c9c9c9', '#dedede', '#9a9a9a', '#ffffff'], dark: ['#1b1a18', '#22333c', '#25301f', '#6d4a50', '#3a3835'],
		satellite: ['#55613a', '#1f3b3a', '#34452a', '#8a7f5c', '#6b6c48'], hybrid: ['#55613a', '#1f3b3a', '#34452a', '#e9896a', '#e8d9a0'], topo: ['#efd9a7', '#7fb2e0', '#c3d69b', '#e0a030', '#c9a26b']
	};
	const baseThumb = (name) => {
		const [land, water, green, road, minor] = THUMBS[name], node = el('span', {class: 'bb-thumb', 'aria-hidden': 'true'});
		const line = 'M8 48C30 44 34 22 58 22S84 12 98 8';
		node.innerHTML = `<svg viewBox="0 0 104 56" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="104" height="56" fill="${land}"/><path d="M62 56c2-14 18-10 22-20s10-8 20-10v30z" fill="${water}"/><path d="M0 0h30c4 10-8 12-10 20S6 28 0 26z" fill="${green}"/>`
			+ `<path d="M0 36 104 18M40 0l14 56M78 0l-6 56" stroke="${minor}" stroke-width="1.500"/><path d="M0 14C30 18 60 40 104 44" stroke="${road}" stroke-width="2.500"/>`
			+ `<path d="${line}" stroke="${BASES[name].dark ? '#ffffff' : '#14202b'}" stroke-width="5.500"/><path d="${line}" stroke="${STATES.ok.color}" stroke-width="3.500"/></svg>`;
		return node;
	};
	const clone = (value) => JSON.parse(JSON.stringify(value));
	const lastFolder = (path) => path.split(' / ').pop();
	const span = (seconds) => {
		const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60);
		return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : m ? `${m} min` : `${Math.round(seconds)} s`;
	};
	const moment = (time) => new Date(time * 1000).toLocaleString('pt-BR', {day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit'});
	/* Disponibilidade nos últimos "days" dias, pela resposta de bbmap.outages. Sem dado no período, up é null. */
	const uptime = ({now, since, outages}, days) => {
		const wanted = now - days * 86400, from = Math.max(wanted, since ?? now), time = now - from;
		const list = outages.filter(([, end]) => (end ?? now) > from);
		const down = list.reduce((sum, [start, end]) => sum + Math.max(0, (end ?? now) - Math.max(start, from)), 0);
		return {days, down, count: list.length, up: time > 0 ? 100 * (1 - Math.min(1, down / time)) : null, partial: since !== null && since - wanted > 7200};
	};
	// Só escreve 100% quando não houve nenhuma queda.
	const percent = (up) => up === null ? '–' : (up === 100 ? '100' : Math.min(99.99, Math.floor(up * 100) / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2})) + '%';
	const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
	// Aceita "23,4" e "23.4". Vazio ou texto vira null.
	const decimal = (text) => /^\s*-?\d+([.,]\d+)?\s*$/.test(text) ? parseFloat(text.replace(',', '.')) : null;
	const oneDecimal = (n) => (Math.abs(n) < .05 ? 0 : n).toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 1});

	/* Potência esperada: valores comuns de projeto, que cada rota pode trocar. */
	const Optic = {
		ATT: {1310: .35, 1550: .22},
		SPLICE_KM: 4, // uma emenda a cada bobina
		WARN: 3, // dB: menos do que isso cabe no erro de leitura do próprio SFP
		DEFAULTS: {wave: '1550', att: .22, splices: null, splice_db: .1, connectors: 2, connector_db: .5, extra: 0, gain: 0, sens: null, tx_a: null, tx_b: null},
		splices: (meters) => Math.floor(meters / 1000 / Optic.SPLICE_KM),
		loss(meters, set) {
			const fiber = meters / 1000 * set.att, splices = (set.splices ?? Optic.splices(meters)) * set.splice_db, connectors = set.connectors * set.connector_db;
			return {fiber, splices, connectors, extra: set.extra, gain: set.gain, total: fiber + splices + connectors + set.extra - set.gain};
		},
		// Abaixo de -39 dBm o equipamento está dizendo que não chega luz.
		read(text) { const value = parseFloat(text); return Number.isFinite(value) && value > -39 ? value : null; }
	};
	const inKm = (m) => (m / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 3, useGrouping: false});
	const plural = (n, one, many) => n.toLocaleString('pt-BR') + ' ' + (n === 1 ? one : many);

	/* ---------- KMZ / KML ---------- */

	const Kml = {
		async read(file) {
			const buffer = await file.arrayBuffer();
			const bytes = new Uint8Array(buffer);
			const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
			const files = zipped ? await this.unzip(buffer) : [bytes];
			const result = {name: file.name.replace(/\.km[lz]$/i, ''), items: [], links: 0, skipped: 0};
			for (const data of files) this.parse(this.decode(data), result);
			return result;
		},

		decode(bytes) {
			const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
			const encoding = (head.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
			try { return new TextDecoder(encoding).decode(bytes); }
			catch (e) { return new TextDecoder().decode(bytes); }
		},

		async unzip(buffer) {
			const view = new DataView(buffer);
			let end = buffer.byteLength - 22;
			while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
			if (end < 0) throw new Error('O arquivo KMZ está corrompido.');

			const result = [];
			let pos = view.getUint32(end + 16, true);
			for (let i = view.getUint16(end + 10, true); i > 0; i--) {
				if (view.getUint32(pos, true) !== 0x02014b50) throw new Error('O arquivo KMZ está corrompido.');
				const method = view.getUint16(pos + 10, true), size = view.getUint32(pos + 20, true);
				const nameLen = view.getUint16(pos + 28, true), local = view.getUint32(pos + 42, true);
				const name = new TextDecoder().decode(new Uint8Array(buffer, pos + 46, nameLen));
				pos += 46 + nameLen + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
				if (!/\.kml$/i.test(name)) continue;

				const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
				const data = new Uint8Array(buffer, start, size);
				if (method === 0) result.push(data);
				else if (method === 8) {
					const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
					result.push(new Uint8Array(await new Response(stream).arrayBuffer()));
				}
				else throw new Error('O KMZ usa uma compactação que não é suportada.');
			}
			if (!result.length) throw new Error('Não há nenhum KML dentro deste KMZ.');
			return result;
		},

		parse(text, result) {
			// Alguns programas exportam prefixos (gx:) sem declarar; o XML estrito recusaria o arquivo.
			if (/<\/?gx:/.test(text) && !/xmlns:gx=/.test(text)) {
				text = text.replace(/<kml\b/, '<kml xmlns:gx="http://www.google.com/kml/ext/2.2"');
			}
			const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, '').trimStart(), 'text/xml');
			if (doc.getElementsByTagName('parsererror').length) throw new Error('O KML tem erro de formato e não pôde ser lido.');

			const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
			const child = (node, name) => [...node.children].find((c) => c.localName === name);
			const text_ = (node, name) => (child(node, name)?.textContent || '').trim();
			const styles = {}, maps = {};

			const readStyle = (node) => {
				const style = {};
				for (const [tag, key] of [['LineStyle', 'line'], ['IconStyle', 'icon'], ['PolyStyle', 'poly']]) {
					const part = child(node, tag);
					const color = part && text_(part, 'color').match(/^#?[0-9a-f]{2}([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
					if (color) style[key] = ('#' + color[3] + color[2] + color[1]).toLowerCase();
					if (part && tag === 'LineStyle' && text_(part, 'width')) style.width = parseFloat(text_(part, 'width'));
				}
				return style;
			};
			for (const node of all(doc, 'Style')) if (node.getAttribute('id')) styles[node.getAttribute('id')] = readStyle(node);
			for (const node of all(doc, 'StyleMap')) {
				for (const pair of all(node, 'Pair')) {
					if (text_(pair, 'key') === 'normal') maps[node.getAttribute('id')] = child(pair, 'Style') ? readStyle(child(pair, 'Style')) : text_(pair, 'styleUrl');
				}
			}
			const resolve = (url, depth = 0) => {
				const id = url.slice(url.indexOf('#') + 1);
				if (styles[id]) return styles[id];
				if (typeof maps[id] === 'object') return maps[id];
				return maps[id] && depth < 5 ? resolve(maps[id], depth + 1) : {};
			};

			const coords = (node) => (node?.textContent || '').trim().split(/\s+/).map((c) => c.split(',').map(Number))
				.filter((c) => c.length >= 2 && Math.abs(c[1]) <= 90 && Math.abs(c[0]) <= 180).map((c) => [c[1], c[0]]);

			const placemark = (node, path) => {
				const style = {...resolve(text_(node, 'styleUrl')), ...(child(node, 'Style') ? readStyle(child(node, 'Style')) : {})};
				const html = text_(node, 'description');
				let descr = html ? new DOMParser().parseFromString(html.replace(/<(br|\/p|\/tr|\/div)\b[^>]*>/gi, '\n$&'), 'text/html').body.textContent : '';
				for (const data of all(node, 'Data')) descr += '\n' + data.getAttribute('name') + ': ' + text_(data, 'value');
				for (const data of all(node, 'SimpleData')) descr += '\n' + data.getAttribute('name') + ': ' + data.textContent.trim();
				descr = descr.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
				const base = {name: text_(node, 'name') || 'Sem nome', grp: path.join(' / ').slice(0, 255), descr};

				const lines = all(node, 'LineString').map((n) => coords(child(n, 'coordinates')));
				for (const track of all(node, 'Track')) {
					lines.push([...track.children].filter((c) => c.localName === 'coord').map((c) => c.textContent.trim().split(/\s+/).map(Number))
						.filter((c) => c.length >= 2 && Math.abs(c[1]) <= 90 && Math.abs(c[0]) <= 180).map((c) => [c[1], c[0]]));
				}
				const valid = lines.filter((part) => part.length > 1);
				const areas = all(node, 'Polygon').map((n) => coords(all(n, 'coordinates')[0])).filter((part) => part.length > 2);
				const points = all(node, 'Point').map((n) => coords(child(n, 'coordinates'))[0]).filter(Boolean);
				const width = Math.max(2, Math.min(12, Math.round(style.width || 4)));

				if (valid.length) result.items.push({...base, type: LINE, geom: valid, color: style.line || '#2774a4', width});
				if (areas.length) result.items.push({...base, type: AREA, geom: areas, color: style.poly || style.line || '#2774a4', width: 2});
				for (const point of points) result.items.push({...base, type: POINT, geom: point, color: style.icon || '#2774a4', width: 4});
				if (!valid.length && !areas.length && !points.length) result.skipped++;
			};

			const walk = (node, path) => {
				for (const item of node.children) {
					if (item.localName === 'Placemark') placemark(item, path);
					else if (item.localName === 'NetworkLink') result.links++;
					else if (item.localName === 'Folder' || item.localName === 'Document') {
						const name = text_(item, 'name');
						walk(item, name && node.localName !== 'kml' ? [...path, name] : path);
					}
				}
			};
			walk(doc.documentElement, []);
		}
	};

	/* ---------- Mapa ---------- */

	/* Nome da porta: o vínculo pode guardar só o índice SNMP, que não é o número da porta. */
	const isIndex = (port) => /^[\d.]+$|octets/i.test(port);
	// ONUs de uma PON: as no ar sobre o total e, das que caíram, o motivo.
	const onuCells = ({online, total, los, power}) => [['No ar', total === undefined ? online : `${online ?? 0} de ${total}`], ['Sem sinal', los], ['Sem energia', power]].filter(([, value]) => value !== undefined).map(([title, value]) => [title, String(value)]);

	const ponReads = ({reads}) => reads.map((one) => ({...one, name: one.name.replace(/^PON \S+: (.)/, (all, first) => first.toUpperCase())}));

	const portLabel = (label) => label.replace(/\s*\(\s*\)$/, '').replace(/(\S)\(/, '$1 (').replace(/^interface\s+/i, '');
	const portName = (end, status) => {
		const port = String(end.port ?? '');
		if (!isIndex(port)) return port;
		const name = status?.label ? portLabel(status.label).replace(/\s+\([\s\S]*\)$/, '') : '';
		return name || (/^\d+$/.test(port) ? 'Porta ' + port : port);
	};

	// O nome que a porta tem no equipamento, sem a descrição, comparado com o nome que veio do LLDP.
	const samePort = (port, name) => {
		const plain = (text) => String(text).replace(/^port[a]?\s+(?=\d)/i, '').replace(/\s+/g, '').toLowerCase(); // 'Porta 13' é a porta 13 do LLDP
		return [portName(port, port), portLabel(port.label || '').replace(/\s*\([\s\S]*$/, '')].some((one) => one && plain(one) === plain(name));
	};

	// Só afirma que a porta é outra quando as duas têm número de posição (0/0/1): há nomes que não dá para comparar.
	const otherPort = (port, name) => {
		const at = (text) => String(text || '').match(/\d+(?:\/\d+)+$/)?.[0], mine = at(portName(port, port));
		return !!mine && !!at(name) && mine !== at(name);
	};

	const CHECK = 'As portas desta rota não batem com a ligação real';
	const DAY = 86400;
	const WIRES_AGE = 300000; // de quanto em quanto tempo relê quem está ligado em cada porta
	const SAME = 1; // pixels: linhas com distância igual até o mouse, uma em cima da outra
	const UPTIME_AGE = 300000; // de quanto em quanto tempo o painel relê a disponibilidade da rota
	const ORDER = ['down', 'high', 'unknown', 'ok']; // do pior para o melhor
	const PLACES = {pop: 'POP', dc: 'Datacenter', other: 'Outro'};
	const REACH = 16; // pixels em volta de um ponto que contam como clique nele

	/* Dica que não sai da área do mapa quando o mouse está perto da borda. */
	const CardTip = L.Tooltip.extend({
		_setPosition(position) {
			const node = this._container, area = this._map.getContainer().getBoundingClientRect();
			node.style.margin = '0';
			L.Tooltip.prototype._setPosition.call(this, position);
			const box = node.getBoundingClientRect();
			const inside = (start, end, from, to) => Math.max(from + 8 - start, Math.min(0, to - 8 - end));
			node.style.margin = `${inside(box.top, box.bottom, area.top, area.bottom)}px 0 0 ${inside(box.left, box.right, area.left, area.right)}px`;
		}
	});

	class BackboneMap {
		constructor(root, config) {
			this.root = root;
			root.bbmap = this;
			this.config = config;
			this.layers = [];
			this.objects = new Map();
			this.routesRead = 0; // quando as portas das rotas foram conferidas com o LLDP
			this.loads = new Map(); // hostid -> consumo do local medido na bateria
			this.facts = new Map(); // hostid -> última leitura do equipamento, para o rack abrir na hora
			this.wires = new Map(); // hostid -> quem está ligado em cada porta
			this.shapes = new Map();
			this.status = {};
			this.selected = null;
			this.toolNodes = {};
			this.mode = 'view'; // view | draw | form | multi | import
			this.multi = new Set();
			this.open = new Set();
			this.folded = new Set(); // o que está recolhido na lista: routes (todas as rotas), state-… (cada situação) e os tipos de serviço
			this.list = 'routes'; // aba da lista: routes, services, lag
			try { this.list = ['services', 'lag'].find((name) => name === localStorage.getItem('bbmap.list')) || 'routes'; } catch (e) { /* sem armazenamento local */ }
			try { this.folded = new Set(JSON.parse(localStorage.getItem('bbmap.folded')) || []); } catch (e) { /* sem armazenamento local */ }
			this.search = '';
			this.groups = [];
			this.lags = {};
			this.lagKnown = new Map();
			this.build();
			this.fillPage();
			this.load(true);
		}

		build() {
			const edit = this.config.can_edit;
			this.fileInput = el('input', {type: 'file', accept: '.kmz,.kml', hidden: true, onchange: () => {
				const file = this.fileInput.files[0];
				this.fileInput.value = '';
				if (file) this.importFile(file);
			}});
			// Clicar em outra ferramenta troca; clicar na que está aberta fecha.
			const tool = (name, label, title, action) => this.toolNodes[name] = el('button', {type: 'button', class: 'bb-tool', title, 'aria-pressed': 'false', onclick: () => {
				const open = this.toolNodes[name].getAttribute('aria-pressed') === 'true';
				const go = () => { if (!open) action(); };
				if (this.guard(go)) go();
			}}, icon(name), el('span', {}, label));
			// Cada grupo de ferramentas recolhe, e o navegador lembra.
			const group = (key, label, ...nodes) => {
				const body = el('div', {class: 'bb-tool-grid'}, nodes), arrow = el('span', {class: 'bb-tool-arrow'});
				const head = el('button', {type: 'button', class: 'bb-tool-head', onclick: () => { this.fold(key); show(); }}, el('span', {}, label), arrow);
				const show = () => {
					body.hidden = this.folded.has(key);
					head.setAttribute('aria-expanded', String(!body.hidden));
					arrow.replaceChildren(icon(body.hidden ? 'open' : 'close'));
				};
				show();
				return el('div', {class: 'bb-tool-group', role: 'group', 'aria-label': label}, head, body);
			};
			this.tools = el('div', {class: 'bb-tools'},
				edit && group('tools-edit', 'Editar o mapa',
					tool('route', 'Desenhar rota', 'Desenhar uma rota no mapa', () => this.startDraw(LINE)),
					tool('pin', 'Novo local', 'Marcar POP, datacenter ou outro lugar', () => this.startDraw(POINT)),
					tool('import', 'Importar KMZ', 'Trazer rotas de um arquivo KMZ ou KML', () => this.fileInput.click()),
					tool('check', 'Selecionar', 'Selecionar várias rotas para juntar ou apagar', () => this.startMulti())
				),
				group('tools-use', 'Ferramentas',
					tool('report', 'Relatórios', 'Quedas, disponibilidade e potência das rotas', () => this.reportForm()),
					tool('fault', 'Rompimento', 'Achar no mapa a distância medida no OTDR', () => this.faultForm()),
					tool('optic', 'Potência', 'Calcular quantos dBm a rota deve receber', () => this.opticForm()),
					tool('export', edit ? 'Exportar' : 'Exportar KMZ', edit ? 'Baixar KMZ, fazer backup e restaurar' : 'Baixar as rotas para o Google Earth', () => this.exportForm()),
					tool('settings', 'Configurações', 'Mapa de fundo, animação, sons e tour', () => this.settingsForm())
				),
				edit && this.fileInput
			);
			this.tree = el('div', {class: 'bb-tree'});
			// Situação das rotas em blocos, como no widget de problemas por severidade. Clicar leva à lista.
			this.stats = Object.fromEntries(['down', 'high', 'ok', 'unknown'].map((state) => [state, el('button', {type: 'button', class: 'bb-stat', style: '--state: ' + STATES[state].color, onclick: () => this.goState(state)}, el('b'), el('span'))]));
			this.share = el('div', {class: 'bb-share', 'aria-hidden': 'true'});
			this.total = el('span', {class: 'bb-muted'});
			this.summary = el('div', {class: 'bb-summary'}, el('div', {class: 'bb-stats'}, Object.values(this.stats)), this.share);
			this.side = el('div', {class: 'bb-side', id: 'bb-side'},
				el('div', {class: 'bb-top'},
					el('h2', {}, 'Rotas'), this.total,
					this.closeSide = el('button', {type: 'button', class: 'bb-icon', title: 'Recolher painel', 'aria-label': 'Recolher painel', 'aria-controls': 'bb-side',
						onclick: () => { this.toggleSide(false); this.openSide.focus(); }}, icon('collapse'))),
				this.summary,
				this.tools,
				el('div', {class: 'bb-search'}, icon('search'), el('input', {type: 'text', placeholder: 'Buscar rota, serviço ou local', 'aria-label': 'Buscar', oninput: (e) => {
					this.search = e.target.value.trim().toLowerCase();
					this.renderTree();
				}})),
				this.lists = el('div', {class: 'bb-lists'}),
				this.tree
			);
			this.canvas = el('div', {class: 'bb-map'});
			this.panel = el('div', {class: 'bb-panel', hidden: true});
			this.roomy = true;
			try { this.roomy = localStorage.getItem('bbmap.roomy') !== '0'; } catch (e) { /* sem armazenamento local */ }
			this.roomyButton = el('button', {type: 'button', class: 'bb-icon bb-size', onclick: () => this.setRoomy(!this.roomy)});
			this.bar = el('div', {class: 'bb-bar', hidden: true, role: 'status'});
			this.info = el('span', {class: 'bb-updated'});
			const toggle = (name, label, action) => el('button', {type: 'button', class: 'bb-toggle', onclick: action}, icon(name), el('span', {}, label));
			const key = (color, label, title = label) => el('span', {title}, el('i', {style: 'background:' + color}), label);
			const keys = el('div', {class: 'bb-keys', id: 'bb-keys'},
				key(STATES.ok.color, 'No ar'), key(STATES.high.color, 'Alerta', STATES.high.label), key(STATES.down.color, 'Caída'), key(STATES.unknown.color, 'Sem dado'),
				key('linear-gradient(90deg, #2774a4 50%, #9b59b6 50%)', 'Sem porta', 'Sem porta vinculada: usa a cor do desenho'));
			// Em tela estreita a legenda fica guardada neste botão.
			const showKeys = (open) => { keys.classList.toggle('bb-open', open); keysButton.setAttribute('aria-expanded', String(open)); };
			const keysButton = el('button', {type: 'button', class: 'bb-toggle bb-keys-button', 'aria-controls': 'bb-keys', 'aria-expanded': 'false',
				onclick: () => showKeys(!keys.classList.contains('bb-open'))}, icon('keys'), el('span', {}, 'Legenda'));
			document.addEventListener('pointerdown', (e) => keys.contains(e.target) || keysButton.contains(e.target) || showKeys(false), true);
			this.legend = el('div', {class: 'bb-legend'},
				keysButton, keys,
				el('div', {class: 'bb-toggles'},
					this.muteButton = el('button', {type: 'button', class: 'bb-toggle bb-mute', title: 'Silenciar alarme', 'aria-label': 'Silenciar alarme', onclick: () => this.silence()},
						icon('mute'), el('span', {}, 'Silenciar')),
					this.tourToggle = toggle('tour', 'Tour', () => this.tour.on ? this.setTour(false) : this.openSettings('tour')),
					this.servicesToggle = toggle('services', 'Serviços', () => this.showServices((shown) => { shown.on = !shown.on; })),
					this.trafficToggle = toggle('traffic', 'Tráfego', () => this.setTraffic(!this.trafficOn)),
					this.soundLink = toggle('sound', 'Som', () => this.openSettings('sound')),
					toggle('settings', 'Configurações', () => this.openSettings())),
				this.info
			);
			this.tourToggle.classList.add('bb-extra');
			this.alarm = el('div', {class: 'bb-alarm', hidden: true, role: 'alert'});
			this.openSide = el('button', {type: 'button', title: 'Mostrar painel de rotas', 'aria-label': 'Mostrar painel de rotas', 'aria-controls': 'bb-side',
				class: 'bb-reopen', onclick: () => { this.toggleSide(true); this.closeSide.focus(); }}, icon('panel'), el('span', {}, 'Rotas'), this.badges = el('span', {class: 'bb-badges'}));
			this.corner = el('div', {class: 'bb-corner'}, this.openSide);
			this.root.append(this.side, el('div', {class: 'bb-stage'}, this.canvas, this.corner, this.bar, this.alarm, this.tourBar = el('div', {class: 'bb-tour', hidden: true}), this.legend, this.panel));

			let side = null;
			try { side = localStorage.getItem('bbmap.side'); } catch (e) { /* sem armazenamento local */ }
			this.toggleSide(side !== '0', false);
			this.map = L.map(this.canvas, {preferCanvas: true, doubleClickZoom: false, renderer: L.canvas({tolerance: 6, padding: 0.3})}).setView([-15, -52], 4);
			this.map.setMaxZoom(19);
			// O padrão de 3 pixels tomava por arrasto o clique de quem ainda está com o mouse em movimento.
			if (this.map.dragging?._draggable) L.setOptions(this.map.dragging._draggable, {clickTolerance: 7});
			// Contorno das rotas, por baixo de todas elas: sem ele a linha some no fundo claro.
			this.map.createPane('bbcasing').style.zIndex = 390;
			this.casings = L.canvas({pane: 'bbcasing', padding: 0.3});
			let base = null;
			try { base = localStorage.getItem('bbmap.base'); } catch (e) { /* sem armazenamento local */ }
			this.setBase(BASES[base] ? base : 'streets', false);
			L.control.scale({imperial: false}).addTo(this.map);
			this.anim = new RouteAnimation(this.map);
			this.lanes = new RouteLanes(this.map);
			let lanes = null;
			try { lanes = localStorage.getItem('bbmap.lanes'); } catch (e) { /* sem armazenamento local */ }
			this.setLanes(lanes !== '0', false);
			this.map.on('zoomend', () => this.applyLanes());
			let grouped = null;
			try { grouped = localStorage.getItem('bbmap.grouped'); } catch (e) { /* sem armazenamento local */ }
			this.grouped = grouped !== '0';
			this.bundles = [];
			this.bundled = new Set();
			// O que está perto na tela muda com o zoom. As etiquetas vêm depois, no moveend.
			this.map.on('zoomend', () => this.grouped && this.drawBundles());
			this.shown = {on: true, off: new Set()};
			let traffic = null;
			try {
				traffic = localStorage.getItem('bbmap.traffic');
				const shown = JSON.parse(localStorage.getItem('bbmap.services'));
				if (Array.isArray(shown?.off)) this.shown = {on: shown.on !== false, off: new Set(shown.off)};
			} catch (e) { /* sem armazenamento local */ }
			this.fan = new Map();
			this.labelSpots = new Map();
			this.labels = L.layerGroup().addTo(this.map);
			this.setTraffic(traffic === '1', false);
			this.map.on('moveend resize', () => this.drawLabels());
			let motion = null;
			try { motion = localStorage.getItem('bbmap.motion'); } catch (e) { /* sem armazenamento local */ }
			this.setMotion(motion === null ? !matchMedia('(prefers-reduced-motion: reduce)').matches : motion === '1', false);
			this.sound = new RouteSound(() => this.drawSound());
			this.soundConfig = {...RouteSound.DEFAULTS};
			this.known = new Map(); // último estado certo de cada rota, sem contar "sem dado"
			this.alarmed = new Set(); // rotas caídas que ainda devem repetir o som
			this.drawSound();
			setInterval(() => this.repeatAlarm(), 1000);
			this.focus = {list: [], current: null, view: null, dismissed: new Set()};
			let focus = null;
			try { focus = localStorage.getItem('bbmap.focus'); } catch (e) { /* sem armazenamento local */ }
			this.setFocus(focus !== '0', false);
			for (const name of ['mousedown', 'wheel', 'touchstart', 'keydown']) {
				this.root.addEventListener(name, () => { this.touched = Date.now(); }, {capture: true, passive: true});
			}
			setInterval(() => this.nextFocus(), FOCUS_TURN);
			this.startTour();
			this.map.on('click', (e) => this.onMapClick(e));
			this.map.on('dblclick', (e) => this.mode === 'draw' ? this.finishDraw() : this.mode === 'view' && this.map.setZoomAround(e.latlng, this.map.getZoom() + 1));
			this.map.on('mousemove', (e) => this.onMapMove(e));
			this.map.on('moveend', () => this.geomEdit && this.drawHandles());
			new ResizeObserver(() => this.map.invalidateSize()).observe(this.canvas);
			document.addEventListener('keydown', (e) => this.onKey(e));
			// Com o som ligado, continua consultando mesmo com a aba em segundo plano.
			setInterval(() => document.hidden && !this.sound.on || this.loadStatus(), REFRESH);
			document.addEventListener('visibilitychange', () => document.hidden || this.loadStatus());
		}

		/* Ocupa a página inteira: sem o título, sem as margens e com o rodapé do Zabbix dentro da lista. */
		fillPage() {
			const main = this.root.closest('main') || this.root.parentElement;
			main.classList.add('bb-main');
			main.closest('.wrapper')?.classList.add('bb-wrapper');
			this.moveHeader();
			const fit = () => {
				this.root.style.height = Math.max(320, window.innerHeight - Math.max(0, this.root.getBoundingClientRect().top)) + 'px';
			};
			const footer = () => {
				const node = document.querySelector('footer[role=contentinfo]');
				if (node) this.side.append(node);
				fit();
			};
			fit();
			window.addEventListener('resize', fit);
			document.addEventListener('fullscreenchange', () => { fit(); this.fullChanged(); });
			// Mensagens do Zabbix aparecem e somem acima do mapa.
			new MutationObserver(fit).observe(main, {childList: true});
			document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', footer) : footer();
		}

		get full() { return document.fullscreenElement === this.root; }

		/* Tela cheia do navegador, como o F11, só com o mapa. O navegador só aceita a partir de um clique. */
		async setFull(on) {
			if (on === this.full) return;
			try {
				if (on) await this.root.requestFullscreen({navigationUI: 'hide'});
				else await document.exitFullscreen();
			}
			catch (e) { if (on) this.message('O navegador não deixou abrir em tela cheia. Use a tecla F11.', true); }
		}

		/* Também passa aqui quem sai pelo Esc. A lista sai de cena na tela cheia e volta depois, se estava aberta. */
		fullChanged() {
			const {full, tour} = this;
			if (full) {
				this.sideBefore = !this.root.classList.contains('bb-closed');
				this.toggleSide(false, false);
			}
			else {
				if (this.sideBefore) this.toggleSide(true, false);
				this.sideBefore = tour.full = false;
			}
			this.map.invalidateSize({pan: false});
			// O mapa mudou de tamanho: enquadra de novo o enlace que está na tela.
			if (tour.on && tour.state === 'run' && tour.last !== null) this.tourShow(tour.last);
			this.drawFull();
		}

		drawFull() {
			const node = this.tourNodes?.full, {full} = this;
			if (!node) return;
			node.title = full ? 'Sair da tela cheia' : 'Tela cheia';
			node.setAttribute('aria-label', node.title);
			node.replaceChildren(icon(full ? 'window' : 'full'));
		}

		toggleSide(open, save = true) {
			this.root.classList.toggle('bb-closed', !open);
			this.openSide.hidden = open;
			if (save) try { localStorage.setItem('bbmap.side', open ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
		}

		/* Botão da barra de baixo: aceso ou riscado, com o estado escrito na dica. */
		setToggle(node, on, text, press = true) {
			node.classList.toggle('bb-off', !on);
			node.title = text;
			node.setAttribute('aria-label', text);
			if (press) node.setAttribute('aria-pressed', String(on));
			this.settings?.sync();
		}

		get mode() { return this.currentMode; }

		set mode(value) {
			this.currentMode = value;
			BbUi.closeMenu();
			if (value === 'view') this.leave = null;
			for (const node of Object.values(this.toolNodes)) node.setAttribute('aria-pressed', 'false');
		}

		/* Entra num modo. "cancel" sai dele sem gravar e "dirty" diz se há algo que se perderia. */
		enter(mode, tool, cancel, dirty = () => false) {
			this.mode = mode;
			this.lag = null;
			this.leave = {cancel, dirty};
			this.toolNodes[tool]?.setAttribute('aria-pressed', 'true');
		}

		/* Enquanto grava, não dá para trocar de ferramenta. Se falhar, volta ao que era. */
		async saving(action) {
			const {leave} = this;
			this.leave = null;
			try { await action(); }
			catch (e) {
				this.leave = leave;
				this.message(e.message, true);
			}
		}

		/* Recolhe a faixa do título e traz para o mapa os botões que ficam nela. */
		moveHeader() {
			// Em tela cheia não há faixa: o botão de sair vem solto, com outro visual. Fica igual ao de entrar.
			const full = document.querySelector('button.layout-mode');
			if (full) {
				full.classList.remove('btn-dashboard-normal');
				this.corner.append(full);
			}
			const header = document.querySelector('.header-title')?.closest('header');
			if (!header) return;
			const menu = header.querySelector('#sidebar-button-toggle');
			if (menu) {
				this.corner.append(menu);
				// Só faz falta quando o menu do Zabbix está no modo escondido.
				const sidebar = document.querySelector('aside.sidebar');
				const update = () => { menu.hidden = !sidebar?.classList.contains('is-hidden'); };
				update();
				if (sidebar) new MutationObserver(update).observe(sidebar, {attributes: true, attributeFilter: ['class']});
			}
			header.classList.add('bb-header');
		}

		/* ----- comunicação ----- */

		async request(action, params = {}, body = null) {
			const url = new URL('zabbix.php', location.href);
			url.search = new URLSearchParams({action, ...params});
			let response, data;
			try {
				response = await fetch(url, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {});
			}
			catch (e) { throw new Error('Sem conexão com o Zabbix.'); }
			try { data = await response.json(); }
			catch (e) { throw new Error('O Zabbix recusou o pedido. Recarregue a página e entre de novo.'); }
			if (data.error) throw new Error(typeof data.error === 'string' ? data.error : data.error.messages?.join(' ') || data.error.title || 'O Zabbix recusou o pedido.');
			return data;
		}

		/* Lê um equipamento. O consumo da bateria nas últimas quedas muda pouco e é caro de achar: vai junto no pedido e vale por uma hora. */
		async readDevice(hostid, more = {}) {
			const load = this.loads.get(String(hostid)), data = await this.request('bbmap.device', {hostid, ...load && Date.now() - load.at < 3600000 && {load: load.amps}, ...more});
			if (data.load !== undefined && (!load || Date.now() - load.at >= 3600000)) this.loads.set(String(hostid), {at: Date.now(), amps: data.load});
			return data;
		}

		/* Última leitura de um equipamento, guardada até fechar a aba e só para quem está conectado agora. */
		keepFact(hostid, data) {
			const fact = {user: this.config.csrf.edit, at: Date.now(), data};
			this.facts.set(String(hostid), fact);
			// Sem espaço no navegador, ela vale só até recarregar a página.
			try { sessionStorage.setItem('bbmap.fact.' + hostid, JSON.stringify(fact)); } catch (e) { try { sessionStorage.removeItem('bbmap.fact.' + hostid); } catch (e) { /* sem armazenamento */ } }
		}

		lastFact(hostid) {
			let fact = this.facts.get(String(hostid));
			try { fact ??= JSON.parse(sessionStorage.getItem('bbmap.fact.' + hostid)); } catch (e) { /* sem armazenamento */ }
			return fact && fact.user === this.config.csrf.edit && Date.now() - fact.at < FACT_AGE ? fact.data : null;
		}

		/* Vai baixando o 3D dos equipamentos de um local enquanto a pessoa ainda não abriu o rack. */
		warmRack(object) {
			const hosts = object?.type === POINT ? this.hostsOf(object).filter(({host_name}) => host_name) : [];
			if (hosts.length && !navigator.connection?.saveData) BbDevice.warm(this.config.device, hosts.map(({hostid}) => this.devices[hostid]));
		}

		edit(op, payload) {
			return this.request('bbmap.edit', {}, {op, payload, [this.config.csrf.name]: this.config.csrf.edit});
		}

		async load(fit = false) {
			try {
				const data = await this.request('bbmap.data');
				this.layers = data.layers;
				this.animation = {...RouteAnimation.DEFAULTS, ...data.animation};
				this.devices = data.devices || {}; // modelo do equipamento de cada host
				if (this.mode === 'view') this.soundConfig = {...RouteSound.DEFAULTS, ...data.sound};
				if (fit) this.open = new Set(data.layers.length === 1 ? [data.layers[0].layerid] : []);
				this.objects = new Map(data.objects.map((object) => [object.objectid, object]));
				this.groups = (data.groups || []).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', {numeric: true}));
				this.sharedPaths = new Map();
				this.routesRead = 0;
				this.uptimes = new Map(); // as portas vinculadas podem ter mudado
				this.drawAll();
				this.renderTree();
				if (fit) this.fit([...this.shapes.keys()]);
				await this.loadStatus();
			}
			catch (e) { this.message(e.message, true); }
		}

		async loadStatus() {
			try {
				const data = await this.request('bbmap.status');
				this.status = data.status;
				this.lags = data.lags || {};
				this.info.textContent = data.time;
				this.info.title = 'Atualizado às ' + data.time;
				this.info.classList.remove('bb-error');
				for (const id of this.shapes.keys()) this.style(id);
				this.syncAnimation();
				this.styleBundles();
				this.drawLabels();
				this.updateSound();
				this.updateFocus();
				if (this.choice?.popup.isOpen()) this.drawChoice();
				// O cartão é da rota ou, no serviço com vários locais, de cada curva.
				for (const shape of this.shapes.values()) for (const one of shape.getTooltip() ? [shape] : shape.getLayers?.() || []) if (one.isTooltipOpen()) one.getTooltip().update();
				for (const {line} of this.bundles) if (line.isTooltipOpen()) line.getTooltip().update();
				if (this.mode === 'view') {
					this.renderTree();
					if (this.selected) this.showDetails(this.selected);
					else if (this.lag) this.showLag(this.lag);
				}
				this.readRoutes();
			}
			catch (e) {
				this.info.textContent = 'Sem atualização';
				this.info.title = e.message;
				this.info.classList.add('bb-error');
			}
		}

		/* ----- desenho dos objetos ----- */

		layerVisible(id) {
			return this.layers.find((layer) => layer.layerid === id)?.visible == 1;
		}

		drawAll() {
			for (const shape of this.shapes.values()) shape.remove();
			this.shapes.clear();
			this.faults ??= L.layerGroup().addTo(this.map);
			this.faults.clearLayers();
			for (const object of this.objects.values()) if (object.info?.fault && this.visible(object)) this.drawFault(object);
			const order = {[AREA]: 0, [LINE]: 1, [SERVICE]: 2, [POINT]: 3};
			const services = this.services;
			this.fan = this.grouped ? new Map() : BbService.fan(services);
			this.labelSpots.clear();
			this.servicesToggle.hidden = !services.length;
			this.setToggle(this.servicesToggle, this.shown.on, `Serviços no mapa: ${this.shown.on ? 'ligados' : 'desligados'} (só neste navegador)`);
			for (const object of [...this.objects.values()].sort((a, b) => order[a.type] - order[b.type])) {
				if (!this.visible(object)) continue;
				const shape = this.shape(object);
				shape.on('click', (e) => this.onShapeClick(object.objectid, e.latlng));
				const tip = (layer, arc) => layer.bindTooltip(new CardTip({sticky: true, className: 'bb-card-tip', opacity: 1, offset: [10, 0]}).setContent(() => this.tooltip(object.objectid, arc)));
				// Serviço com vários locais: cada curva mostra o destino dela.
				if (object.type === SERVICE && object.geom.length > 1) shape.getLayers().forEach((line, i) => tip(line, i));
				else tip(shape);
				shape.addTo(this.map);
				this.shapes.set(object.objectid, shape);
				this.style(object.objectid);
			}
			this.map.closePopup();
			this.lanes.set([...this.shapes.keys()].map((id) => this.objects.get(id)).filter((object) => object.type === LINE)
				.map(({objectid, width, geom}) => ({id: objectid, width, geom})));
			this.applyLanes();
			this.drawBundles();
			this.drawLabels();
		}

		/* ----- serviços agrupados ----- */

		setGrouped(on) {
			this.grouped = on;
			this.settings?.sync();
			try { localStorage.setItem('bbmap.grouped', on ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
			this.drawAll();
		}

		/* Uma linha para todos os serviços que ligam os mesmos lugares. As curvas deles ficam escondidas até um ser escolhido. */
		drawBundles() {
			for (const {line} of this.bundles) line.remove();
			const services = [...this.shapes.keys()].map((id) => this.objects.get(id)).filter((object) => object?.type === SERVICE);
			this.bundles = this.grouped ? BbService.bundles(this.map, services) : [];
			this.bundled = new Set(this.bundles.flatMap(({items}) => items.map(({id, i}) => `${id}/${i}`)));
			for (const group of this.bundles) {
				const arc = BbService.arc(this.map, group.a, group.b);
				group.spots = BbService.spots([arc]);
				group.size = this.map.project(group.a).distanceTo(this.map.project(group.b));
				group.line = this.nearestFirst(L.polyline(arc)).on('click', (e) => this.onBundleClick(group, e.latlng))
					.bindTooltip(new CardTip({sticky: true, className: 'bb-card-tip', opacity: 1, offset: [10, 0]}).setContent(() => this.bundleTip(group))).addTo(this.map);
				// Com a lista aberta, o cartão só atrapalha.
				group.line.on('tooltipopen', () => { if (this.choice?.popup.isOpen()) group.line.closeTooltip(); });
			}
			for (const {objectid} of services) this.styleService(objectid);
			this.styleBundles();
			this.liftPoints();
		}

		bundleNow({items, ids}) {
			const down = new Set(items.filter(({id, i}) => this.serviceNow(this.objects.get(id)).down[i]).map(({id}) => id)).size;
			const colors = new Set(ids.map((id) => this.objects.get(id).color));
			return {down, color: down ? STATES.down.color : colors.size > 1 ? '#64748b' : [...colors][0], label: down ? `${down} de ${ids.length} fora` : `${ids.length} serviços`};
		}

		styleBundles() {
			const chosen = this.objects.get(this.selected)?.type === SERVICE;
			for (const group of this.bundles) {
				// O traço do tipo mais comum, maior quanto mais grossa a linha: senão os espaços se fecham.
				const kinds = group.ids.map((id) => kindOf(this.objects.get(id))), count = (kind) => kinds.filter((one) => one === kind).length;
				const kind = kinds.reduce((best, one) => count(one) > count(best) ? one : best), weight = Math.min(6, 2 + group.ids.length);
				group.line.setStyle({color: this.bundleNow(group).color, weight, opacity: chosen || group.ids.every((id) => this.dimmed(id)) ? 0.18 : 0.95,
					dashArray: BbService.KINDS[kind].dash.split(' ').map((n) => Math.round(n * weight / 3)).join(' ')});
			}
		}

		/* Os locais de cada ponta: ["SW-A", "SW-B e mais 2"]. */
		bundleEnds({items}) {
			const names = [new Set(), new Set()];
			for (const {id, i, flip} of items) [0, i + 1].forEach((site, side) => names[flip ? 1 - side : side].add(this.siteName(this.objects.get(id), site)));
			return names.map((set) => [...set][0] + (set.size > 1 ? ` e mais ${set.size - 1}` : ''));
		}

		/* Cada curva do grupo: estado e tráfego dela, todos vistos da mesma ponta. */
		bundleRows({items}) {
			const single = ({id}) => this.objects.get(id).geom.length === 1, target = ({flip}) => flip ? 0 : 1;
			// Com vários locais só a porta do destino vale (a do principal soma todos): a ponta com mais destinos é a de quem olha.
			const many = items.filter((item) => !single(item)), view = many.length && many.filter((item) => target(item) === 1).length * 2 >= many.length ? 1 : 0;
			const rows = this.byName(items.map(({id}) => id)).filter((id, i, all) => all.indexOf(id) === i).flatMap((id) => items.filter((item) => item.id === id)).map((item) => {
				const {id, i} = item, object = this.objects.get(id), now = this.serviceNow(object), links = this.status[id]?.links || [];
				const ends = [{end: object.links[0]?.a, now: links[0]?.a, side: 1 - target(item)}, {end: object.links[i]?.b, now: links[i]?.b, side: target(item)}].filter(({end}) => end);
				const states = ends.map((one) => one.now?.state || 'unknown');
				const state = !ends.length ? '' : now.down[i] ? 'down' : ['high', 'unknown', 'ok'].find((name) => states.includes(name)) || 'unknown';
				// Medido na outra ponta, o que entra lá é o que sai daqui. VLAN que não conta tráfego marca zero: vale a outra porta.
				const flows = ends.filter((one) => single(item) || one.side === target(item)).filter((one) => BbService.flow(one.now))
					.map(({now: {bps}, side}) => side === view ? bps : {in: bps.out, out: bps.in, far: true});
				const busy = ({in: down = 0, out: up = 0}) => down + up > 0;
				flows.sort((a, b) => busy(b) - busy(a) || !!a.far - !!b.far);
				return {object, i, state, flow: state === 'down' ? null : flows[0]};
			});
			const rank = ({state}) => ['down', 'high'].indexOf(state) + 1 || 3;
			return {view, rows: rows.sort((a, b) => rank(a) - rank(b))};
		}

		bundleTip(group) {
			const now = this.bundleNow(group), names = this.bundleEnds(group), {view, rows} = this.bundleRows(group), count = (state) => rows.filter((row) => row.state === state).length;
			const chip = now.down ? {color: now.color, label: now.label} : count('high') ? {color: STATES.high.color, label: `${count('high')} em alerta`} : count('ok') ? STATES.ok : count('unknown') ? STATES.unknown : null;
			const cells = ({state, flow}) => flow ? ['in', 'out'].map((side) => el('span', {class: 'bb-flow-' + side}, BbService.short(flow[side])))
				: [el('span', {class: 'bb-bundle-note ' + (state === 'down' ? 'bb-tip-out' : 'bb-muted')}, state === 'down' ? 'Fora do ar' : state ? 'Sem dado' : 'Sem porta')];
			const more = rows.length - 8;
			return el('div', {class: 'bb-tip bb-bundle'},
				el('div', {class: 'bb-tip-top', style: chip ? `--chip: ${chip.color}` : ''},
					el('div', {class: 'bb-tip-head'}, el('div', {class: 'bb-bundle-ends'}, names.map((name) => el('strong', {}, name))), chip && el('span', {class: 'bb-chip'}, chip.label))),
				el('div', {class: 'bb-bundle-row bb-bundle-head'}, el('span', {}, plural(group.ids.length, 'serviço', 'serviços')), el('span', {}, 'Download'), el('span', {}, 'Upload')),
				rows.slice(0, 8).map((row) => el('div', {class: 'bb-bundle-row'},
					el('i', {style: 'background:' + (STATES[row.state]?.color || 'var(--bb-line)')}),
					el('span', {}, el('b', {}, row.object.name), el('small', {class: 'bb-muted'}, [BbService.KINDS[kindOf(row.object)].label, row.object.info.code,
						rows.filter(({object}) => object === row.object).length > 1 && this.siteName(row.object, row.i + 1)].filter(Boolean).join(' · '))),
					cells(row))),
				el('div', {class: 'bb-tip-foot bb-muted'}, more > 0 && el('div', {}, `Mais ${more}. Clique para ver todos.`),
					rows.some(({flow}) => flow) && el('div', {}, `Tráfego visto de ${names[view]}`), more <= 0 && el('div', {}, 'Clique para escolher um serviço')));
		}

		/* A etiqueta é só do grupo; a linha pode ter rotas e outros serviços no mesmo lugar. */
		onBundleClick({ids, line}, latlng, around = true) {
			if (this.mode !== 'view') return;
			line.closeTooltip();
			this.clickedObject = true;
			this.openChoice(around ? [...new Set([...ids, ...this.linesAt(latlng)])] : ids, latlng);
		}

		byName(ids) {
			return [...ids].sort((a, b) => this.objects.get(a).name.localeCompare(this.objects.get(b).name, undefined, {numeric: true}));
		}

		/* ----- rotas no mesmo caminho ----- */

		setLanes(on, save = true) {
			this.lanesOn = on;
			this.settings?.sync();
			if (save) try { localStorage.setItem('bbmap.lanes', on ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
			this.applyLanes();
		}

		/* Redesenha na faixa de cada rota. O afastamento é em pixels, então muda a cada zoom. */
		applyLanes() {
			const old = this.drawn || new Map(), lanes = this.lanesOn ? this.lanes.get() : new Map();
			this.drawn = new Map();
			for (const [id, shape] of this.shapes) {
				const parts = lanes.get(id)?.map((part) => part.map((point) => point.latlng));
				if (parts) this.drawn.set(id, parts);
				if (!parts && !old.has(id)) continue;
				shape.setLatLngs(parts || this.objects.get(id).geom);
				shape.casing?.setLatLngs(parts || this.objects.get(id).geom);
			}
			this.syncAnimation();
		}

		onShapeClick(id, latlng) {
			const ids = this.mode === 'view' && [LINE, SERVICE].includes(this.objects.get(id).type) ? this.linesAt(latlng, id) : [id];
			if (ids.length < 2) {
				const [one] = ids, object = this.objects.get(one), view = this.mode === 'view';
				this.onObjectClick(one);
				// Local com equipamento: o clique no mapa abre o rack dele.
				if (view && object.type === POINT && this.hostsOf(object).some(({host_name}) => host_name)) this.openRack(object);
				return;
			}
			this.clickedObject = true;
			this.openChoice(ids, latlng);
		}

		/* Distância em pixels de cada linha que recebe o mouse até o ponto: rotas, serviços e linhas agrupadas. */
		gaps(point) {
			const lines = [];
			for (const [id, shape] of this.shapes) {
				const type = this.objects.get(id)?.type;
				if (type === LINE) lines.push({line: shape, ids: [id]});
				else if (type === SERVICE) shape.getLayers().forEach((line) => lines.push({line, ids: [id]}));
			}
			return [...lines, ...this.bundles].filter(({line}) => line?._map && line.options.interactive)
				.map(({line, ids}) => ({line, ids, gap: line.closestLayerPoint(point)?.distance ?? Infinity}));
		}

		/* O que está mais perto do clique. Só volta mais de um quando estão um em cima do outro e não dá para saber qual é. */
		linesAt(latlng, id) {
			const gaps = this.gaps(this.map.latLngToLayerPoint(latlng)), best = Math.min(...gaps.map(({gap}) => gap));
			const ids = best < Infinity ? gaps.filter(({gap}) => gap <= best + SAME).flatMap((one) => one.ids) : [id];
			return [...new Set(ids)];
		}

		/* Com linhas lado a lado, o cartão e o clique são da mais próxima do mouse, não da que foi desenhada por cima. */
		nearestFirst(line) {
			const own = line._containsPoint;
			line._containsPoint = (...args) => {
				if (!own.apply(line, args)) return false;
				const gap = line.closestLayerPoint(args[0])?.distance ?? Infinity;
				return !this.gaps(args[0]).some((other) => other.line !== line && other.gap < gap - SAME);
			};
			return line;
		}

		openChoice(ids, latlng) {
			const services = ids.filter((id) => this.objects.get(id).type === SERVICE).length;
			const title = !services ? 'rotas passam aqui' : services === ids.length ? 'serviços aqui' : 'rotas e serviços aqui';
			this.choice = {ids: this.byName(ids), title, popup: L.popup({className: 'bb-choice', maxHeight: 260, minWidth: 200, maxWidth: 320})};
			this.drawChoice();
			this.choice.popup.setLatLng(latlng).openOn(this.map);
		}

		drawChoice() {
			const {ids, popup, title} = this.choice;
			popup.setContent(el('div', {}, el('strong', {}, `${ids.length} ${title}`), ids.map((id) => {
				const object = this.objects.get(id), now = object.type === SERVICE && this.serviceNow(object), state = now ? now.label && now : STATES[this.stateOf(id)];
				return el('button', {type: 'button', class: 'bb-item', onclick: () => { this.map.closePopup(); this.onObjectClick(id); this.clickedObject = false; }},
					el('i', {class: 'bb-dash', style: 'background:' + (state?.color || object.color)}), el('span', {}, object.name), state && el('small', {}, state.label));
			})));
		}

		boundsOf(id) {
			const {type, geom} = this.objects.get(id);
			if (type === SERVICE && this.shapes.has(id)) return this.shapes.get(id).getBounds();
			return L.latLngBounds(type === POINT ? [geom] : geom.flat());
		}

		/* ----- mapa de fundo ----- */

		setBase(name, save = true) {
			clearTimeout(this.baseRetry);
			this.baseTurn = {};
			if (BASES[name].vector) this.drawVector(name, this.baseTurn);
			else this.drawTiles(name);
			this.base = name;
			this.settings?.sync();
			if (save) try { localStorage.setItem('bbmap.base', name); } catch (e) { /* sem armazenamento local */ }
		}

		clearBase(name) {
			this.baseLayers?.forEach((layer) => layer.remove());
			this.baseLayers = [];
			// Mesma cor do mapa por trás dele: sem isso as emendas e o carregamento aparecem como um quadriculado.
			this.canvas.style.background = BASES[name].back;
			this.casingColor = BASES[name].dark ? '#ffffff' : '#14202b';
			for (const shape of this.shapes.values()) shape.casing?.setStyle({color: this.casingColor});
		}

		drawTiles(name) {
			const {url, max_zoom, attribution} = this.config.tiles;
			this.clearBase(name);
			this.baseLayers = (BASES[name].tiles || [{url, native: max_zoom, attribution, className: BASES[name].className}]).map((tile) =>
				L.tileLayer(tile.url, {maxZoom: 19, maxNativeZoom: tile.native, attribution: tile.attribution, className: tile.className || ''}).addTo(this.map));
		}

		/* Mapa desenhado no navegador. Qualquer falha cai no mapa parecido do Zabbix, e tenta de novo mais tarde. */
		async drawVector(name, turn) {
			const base = BASES[name];
			const fail = (text, retry = true) => {
				if (this.baseTurn !== turn) return;
				this.baseTurn = {};
				this.drawTiles(base.backup);
				if (this.baseWarned !== name) this.message(`${text} Usando o mapa "${BASES[base.backup].label}".`, true);
				this.baseWarned = name;
				if (retry) this.baseRetry = setTimeout(() => this.setBase(name, false), VECTOR_RETRY);
			};
			this.clearBase(name);
			const probe = document.createElement('canvas').getContext('webgl2');
			if (!probe) { fail('Este navegador não consegue desenhar este mapa.', false); return; }
			probe.getExtension('WEBGL_lose_context')?.loseContext();

			let style;
			try {
				const stop = new AbortController();
				let timer;
				[style] = await Promise.race([
					Promise.all([
						fetch(`https://tiles.openfreemap.org/styles/${base.vector}`, {signal: stop.signal}).then((response) => {
							if (!response.ok) throw new Error('HTTP ' + response.status);
							return response.json();
						}),
						this.loadVector()
					]),
					new Promise((resolve, reject) => { timer = setTimeout(() => { stop.abort(); reject(new Error('demorou')); }, VECTOR_WAIT); })
				]).finally(() => clearTimeout(timer));
			}
			catch (e) { fail('O mapa não respondeu.'); return; }
			if (this.baseTurn !== turn) return;

			for (const layer of style.layers) {
				const color = base.colors?.[layer.id];
				if (color) layer.paint[layer.type === 'symbol' ? 'text-color' : 'line-color'] = color;
				// Os estilos dão preferência ao nome em inglês.
				const text = layer.layout?.['text-field'];
				if (text) layer.layout['text-field'] = JSON.parse(JSON.stringify(text).replaceAll('"name_en"', '"name:pt"'));
			}
			const layer = L.maplibreGL({style, attributionControl: {customAttribution: VECTOR_BY}, fadeDuration: 0});
			try { layer.addTo(this.map); }
			catch (e) {
				try { layer.remove(); } catch (again) { /* parou antes de ficar pronto */ }
				fail('Este navegador não consegue desenhar este mapa.', false);
				return;
			}
			this.baseLayers = [layer];
			const gl = layer.getMaplibreMap();
			let errors = 0, lost;
			gl.on('error', () => { if (++errors === 12) fail('O mapa parou de responder.'); });
			gl.on('data', (e) => { if (e.dataType === 'source' && e.tile) { errors = 0; this.baseWarned = null; } });
			gl.on('styleimagemissing', ({id}) => { if (!gl.hasImage(id)) gl.addImage(id, {width: 1, height: 1, data: new Uint8Array(4)}); });
			gl.on('webglcontextlost', () => { lost = setTimeout(() => fail('A placa de vídeo parou de desenhar o mapa.'), 10000); });
			gl.on('webglcontextrestored', () => clearTimeout(lost));
		}

		loadVector() {
			this.vectorReady ??= this.config.vector_js.reduce((before, src) => before.then(() => new Promise((resolve, reject) => {
				document.head.append(el('script', {src, onload: resolve, onerror: () => reject(new Error(src))}));
			})), Promise.resolve()).catch((e) => { this.vectorReady = null; throw e; });
			return this.vectorReady;
		}

		/* ----- foco na rota caída ----- */

		setFocus(on, save = true) {
			this.focusOn = on;
			this.settings?.sync();
			if (save) try { localStorage.setItem('bbmap.focus', on ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
			if (on) this.focus.dismissed.clear();
			this.touched = 0;
			on ? this.updateFocus() : this.endFocus(true);
		}

		/* Compara com a leitura anterior: foca quem caiu agora e solta quem voltou. */
		updateFocus() {
			const {focus} = this;
			if (!this.focusOn || this.mode !== 'view') return;
			const down = [...this.shapes.keys()].filter((id) => this.objects.get(id).type === LINE && this.stateOf(id) === 'down');
			for (const id of focus.dismissed) if (!down.includes(id)) focus.dismissed.delete(id);
			const list = down.filter((id) => !focus.dismissed.has(id));
			const fresh = list.filter((id) => !focus.list.includes(id));
			const back = focus.list.filter((id) => ['ok', 'high'].includes(this.stateOf(id))).map((id) => this.objects.get(id)?.name).filter(Boolean);
			focus.list = list;

			if (back.length) this.message((back.length === 1 ? 'Rota voltou: ' : 'Rotas voltaram: ') + back.join(', '));
			if (!list.length) this.endFocus(true);
			else if (fresh.length) this.focusOnRoute(fresh[0]);
			else if (!list.includes(focus.current)) this.focusOnRoute(list[0]);
			else this.drawAlarm();
		}

		focusOnRoute(id, force = false) {
			const {focus} = this;
			// A queda tem preferência: o tour sai de cena e continua quando ela acabar.
			if (this.tour.id) this.leaveTour();
			if (!focus.current) focus.view = {center: this.map.getCenter(), zoom: this.map.getZoom()};
			focus.current = id;
			this.restyle();
			this.drawAlarm();
			if (!force && Date.now() - (this.touched || 0) < FOCUS_IDLE) return;
			const move = this.anim.enabled && !document.hidden;
			this.map[move ? 'flyToBounds' : 'fitBounds'](this.boundsOf(id),
				{paddingTopLeft: [50, 90], paddingBottomRight: [50, 50], maxZoom: 15, ...(move ? {duration: 1.5} : {animate: false})});
		}

		nextFocus() {
			const {list, current} = this.focus;
			if (list.length < 2 || this.mode !== 'view' || this.selected || this.lag || document.hidden || Date.now() - (this.touched || 0) < FOCUS_IDLE) return;
			this.focusOnRoute(list[(list.indexOf(current) + 1) % list.length]);
		}

		endFocus(restore) {
			const {focus} = this;
			this.alarm.hidden = true;
			focus.list = [];
			if (!focus.current) return;
			focus.current = null;
			this.restyle();
			if (restore && Date.now() - (this.touched || 0) >= FOCUS_IDLE) this.map.setView(focus.view.center, focus.view.zoom, {animate: false});
		}

		/* A pessoa já viu: não foca de novo estas rotas até elas voltarem e caírem outra vez. */
		dismissFocus(restore) {
			this.focus.list.forEach((id) => this.focus.dismissed.add(id));
			if (restore) this.touched = 0;
			this.endFocus(restore);
		}

		drawAlarm() {
			const {list, current} = this.focus, object = this.objects.get(current);
			const ports = object.links.flatMap((link, index) => ['a', 'b'].filter((side) => this.status[current]?.links?.[index]?.[side]?.state === 'down')
				.map((side) => `${link[side].host_name}, ${portName(link[side], this.status[current].links[index][side]).replace(/^Porta /, 'porta ')}`));
			const groups = this.groupsOf(current).map((group) => ({name: group.name, now: this.lagState(group)}));
			this.alarm.replaceChildren(
				el('div', {}, el('strong', {}, 'Rota caída: ' + object.name), ports.length > 0 && el('div', {}, 'Sem link: ' + ports.join(' · ')),
					groups.map(({name, now}) => el('div', {class: 'bb-alarm-lag'}, el('b', {}, `${name}: ${now.label}. `), now.text))),
				...(list.length > 1 ? [button(`${list.indexOf(current) + 1} de ${list.length} ›`, () =>
					this.focusOnRoute(list[(list.indexOf(current) + 1) % list.length], true))] : []),
				button('Localizar rompimento', () => { const go = () => this.faultForm(current); if (this.guard(go)) go(); }),
				button('Ver rota', () => { this.focusOnRoute(current, true); this.select(current); }),
				button('Voltar ao mapa', () => { this.select(null); this.silence(); this.dismissFocus(true); })
			);
			this.alarm.hidden = false;
		}

		restyle() {
			for (const id of this.shapes.keys()) this.style(id);
			this.syncAnimation();
			this.styleBundles();
			this.drawLabels();
		}

		/* Fica apagada quem não está caída enquanto há uma rota em foco. */
		dimmed(id) {
			if (this.tour.id && this.tour.id === this.selected) return id !== this.selected && this.objects.get(id).type === LINE;
			return !!this.focus.current && this.stateOf(id) !== 'down' && id !== this.selected;
		}

		/* ----- tour pelos enlaces ----- */

		startTour() {
			// id: enlace na tela; last: último visitado; left: tempo que falta; hold: pausado no botão.
			// startFull: começar em tela cheia; full: foi o tour que abriu a tela cheia.
			this.tour = {on: false, seconds: 20, overview: true, startFull: false, full: false, id: null, last: null, left: 0, hold: false, state: null};
			try {
				const saved = JSON.parse(localStorage.getItem('bbmap.tour')) || {};
				if (saved.seconds >= 5 && saved.seconds <= 300) this.tour.seconds = +saved.seconds;
				if (typeof saved.overview === 'boolean') this.tour.overview = saved.overview;
				this.tour.startFull = saved.startFull === true;
				this.tour.on = saved.on === true;
			} catch (e) { /* sem armazenamento local */ }
			this.drawTourToggle();
			let before = performance.now();
			setInterval(() => {
				const now = performance.now(), passed = Math.min(now - before, 2000);
				before = now;
				this.tourTick(passed);
			}, 500);
		}

		saveTour() {
			const {on, seconds, overview, startFull} = this.tour;
			try { localStorage.setItem('bbmap.tour', JSON.stringify({on, seconds, overview, startFull})); } catch (e) { /* sem armazenamento local */ }
		}

		drawTourToggle() {
			const {on} = this.tour;
			this.setToggle(this.tourToggle, on, `Tour pelos enlaces: ${on ? 'ligado, clique para parar' : 'desligado'} (só neste navegador)`);
		}

		setTour(on) {
			const {tour} = this, routes = this.tourRoutes();
			if (on && !routes.length) { this.message('Nenhuma rota com porta vinculada nas camadas marcadas.', true); return; }
			const showing = tour.id;
			Object.assign(tour, {on, last: null, left: 0, hold: false, state: null});
			this.touched = 0;
			this.saveTour();
			this.drawTourToggle();
			if (on) {
				if (tour.startFull && !this.full) { tour.full = true; this.setFull(true); }
				this.tourTick(0);
				return;
			}
			if (tour.full) this.setFull(false);
			this.tourBar.hidden = true;
			this.leaveTour();
			if (showing) this.fit(routes);
		}

		/* Rotas com porta vinculada nas camadas marcadas, na ordem da lista. */
		tourRoutes() {
			const order = new Map(this.layers?.map((layer, i) => [layer.layerid, i]));
			return [...this.shapes.keys()].filter((id) => this.objects.get(id)?.type === LINE && this.objects.get(id).links.length)
				.map((id) => this.objects.get(id))
				.sort((a, b) => order.get(a.layerid) - order.get(b.layerid) || a.name.localeCompare(b.name, 'pt-BR', {numeric: true}))
				.map((object) => object.objectid);
		}

		leaveTour() {
			const {id} = this.tour;
			this.tour.id = null;
			if (id && this.selected === id) this.select(null);
			this.restyle();
		}

		tourTick(passed) {
			const {tour} = this;
			if (!tour.on || !this.objects.size || document.hidden) return;
			const wait = TOUR_IDLE - (Date.now() - (this.touched || 0));
			const state = this.mode !== 'view' || this.focus.current ? 'away' : tour.hold ? 'hold' : wait > 0 ? 'touched' : 'run';
			const back = state === 'run' && tour.state !== 'run';
			tour.state = state;
			if (state === 'away' && tour.id) { tour.id = null; this.restyle(); }
			if (state === 'run') {
				tour.left -= passed;
				// Na volta de uma pausa, mostra de novo o mesmo enlace: o mapa pode ter sido movido.
				if (back) this.tourShow(tour.last !== null && this.tourStops().includes(tour.last) ? tour.last : this.tourNext(1));
				else if (tour.left <= 0) this.tourShow(this.tourNext(1));
			}
			if (tour.on) this.drawTour(wait);
		}

		/* Paradas da volta: os enlaces e, no fim, o mapa inteiro. */
		tourStops() {
			const routes = this.tourRoutes();
			return this.tour.overview && routes.length > 1 ? [...routes, 'all'] : routes;
		}

		tourNext(step) {
			const stops = this.tourStops(), at = stops.indexOf(this.tour.last);
			return stops[at < 0 ? 0 : (at + step + stops.length) % stops.length];
		}

		tourShow(stop) {
			const {tour} = this;
			if (stop === undefined) { this.setTour(false); this.message('Tour encerrado: nenhuma rota com porta vinculada nas camadas marcadas.'); return; }
			const same = tour.last === stop && this.selected === tour.id && tour.id;
			tour.last = stop;
			tour.left = tour.seconds * 1000;
			tour.id = stop === 'all' ? null : stop;
			this.map.closePopup();
			this.select(tour.id);
			this.restyle();
			const side = tour.id ? this.panelSide() : 40;
			if (tour.id) this.map.fitBounds(this.boundsOf(tour.id), {paddingTopLeft: [60, 80], paddingBottomRight: [side, 50], maxZoom: 15, animate: false});
			else this.fit(this.tourRoutes());
			// Corte com transição curta: voar entre enlaces distantes carrega mapa demais para uma TV.
			if (!same && this.anim.enabled) this.canvas.animate([{opacity: .25}, {opacity: 1}], {duration: 500, easing: 'ease-out'});
		}

		drawTour(wait) {
			const {tour} = this, stops = this.tourStops();
			this.tourBar.hidden = tour.state === 'away' || !tour.on;
			if (this.tourBar.hidden) return;
			if (!this.tourNodes) {
				const act = (name, title, action) => el('button', {type: 'button', class: 'bb-icon', title, 'aria-label': title, onclick: () => { this.touched = 0; action(); this.tourTick(0); }}, icon(name));
				const go = (step) => () => { tour.state = 'run'; this.tourShow(this.tourNext(step)); };
				const nodes = this.tourNodes = {name: el('strong'), note: el('span', {class: 'bb-muted'}), fill: el('i')};
				nodes.pause = act('pause', 'Pausar', () => { tour.hold = tour.state === 'run'; });
				nodes.full = act('full', 'Tela cheia', () => this.setFull(!this.full));
				this.tourBar.append(el('div', {class: 'bb-tour-text'}, nodes.name, nodes.note),
					el('div', {class: 'bb-tour-buttons'}, act('prev', 'Enlace anterior', go(-1)), nodes.pause, act('next', 'Próximo enlace', go(1)), nodes.full,
						act('adjust', 'Ajustar o tour', () => this.openSettings('tour')), act('stop', 'Parar o tour', () => this.setTour(false))),
					el('div', {class: 'bb-tour-time'}, nodes.fill));
				this.drawFull();
			}
			const {name, note, fill, pause} = this.tourNodes, running = tour.state === 'run';
			name.textContent = tour.last === 'all' ? 'Todos os enlaces' : this.objects.get(tour.last)?.name || 'Tour pelos enlaces';
			const at = stops.indexOf(tour.last) + 1, many = stops.filter((stop) => stop !== 'all').length;
			note.textContent = tour.state === 'hold' ? 'Tour pausado' : tour.state === 'touched' ? `Tour pausado, volta em ${Math.ceil(wait / 1000)} s`
				: tour.last === 'all' ? 'Fim da volta' : `Enlace ${at} de ${many}`;
			const spent = 100 - tour.left / tour.seconds / 10;
			fill.style.width = Math.max(0, Math.min(100, spent)) + '%';
			if (pause.dataset.on !== String(running)) {
				pause.dataset.on = String(running);
				pause.title = running ? 'Pausar' : 'Continuar';
				pause.setAttribute('aria-label', pause.title);
				pause.replaceChildren(icon(running ? 'pause' : 'play'));
			}
		}

		/* ----- configurações ----- */

		/* Abre numa aba. Se o painel já estiver aberto, só troca de aba, sem perder o que foi mudado. */
		openSettings(tab) {
			if (this.settings) { if (tab) this.settings.show(tab); return; }
			const go = () => this.settingsForm(tab);
			if (this.guard(go)) go();
		}

		/* Tudo num painel só. O que é deste navegador vale na hora; o que é de todos espera o "Salvar". */
		settingsForm(tab = this.settingsTab || 'map') {
			this.select(null);
			const edit = this.config.can_edit, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
			let animation = this.animation, sound = this.soundConfig;
			const draft = {...sound};
			this.animation = {...animation};
			const changed = () => !same(this.animation, animation) || !same(draft, sound);
			const apply = () => { for (const id of this.shapes.keys()) this.style(id); this.syncAnimation(); };

			const synced = [];
			const own = (title) => this.settingHead(title, 'Só neste navegador'), everyone = (title) => this.settingHead(title, 'Para todos os usuários');
			const toggle = (label, hint, get, set) => {
				const input = el('input', {type: 'checkbox', class: 'bb-check bb-switch', onchange: () => set(input.checked)});
				synced.push(() => { input.checked = get(); });
				return el('label', {class: 'bb-setting'}, el('span', {}, el('b', {}, label), hint && el('small', {class: 'bb-muted'}, hint)), input);
			};
			const locked = (text) => el('p', {class: 'bb-muted'}, text);

			const tabs = {
				map: () => {
					const base = BbUi.choices({kind: 'cards', label: 'Mapa de fundo', value: this.base, onchange: (value) => this.setBase(value),
						options: Object.fromEntries(Object.entries(BASES).map(([value, {label}]) => [value, {label, node: baseThumb(value)}]))});
					base.classList.add('bb-bases');
					synced.push(() => base.set(this.base));
					return [
						own('Mapa de fundo'), base, own('O que aparece no mapa'),
						this.services.length > 0 && toggle('Serviços', 'Arcos de L2VC, VPLS, L3VPN e transportes', () => this.shown.on, (on) => this.showServices((shown) => { shown.on = on; })),
						this.services.length > 1 && toggle('Agrupar serviços', 'Uma linha só para os que ligam os mesmos lugares', () => this.grouped, (on) => this.setGrouped(on)),
						toggle('Tráfego', 'Escreve em cada rota quanto está passando', () => this.trafficOn, (on) => this.setTraffic(on)),
						toggle('Separar rotas', 'Lado a lado quando passam pelo mesmo lugar', () => this.lanesOn, (on) => this.setLanes(on)),
						toggle('Zoom na queda', 'Aproxima da rota que caiu', () => this.focusOn, (on) => this.setFocus(on))
					];
				},
				motion: () => {
					const unlinked = el('input', {type: 'checkbox', class: 'bb-check bb-switch', checked: this.animation.unlinked, onchange: () => { this.animation.unlinked = unlinked.checked; change(); }});
					return [
						own('Animação'), toggle('Animar as rotas', 'Desligue se o computador ficar lento', () => this.anim.enabled, (on) => this.setMotion(on)),
						!edit && everyone('Efeitos'),
						...(edit ? [this.animationFields(this.animation, change),
							el('label', {class: 'bb-setting'}, el('span', {}, el('b', {}, 'Rotas sem porta vinculada'), el('small', {class: 'bb-muted'}, 'Animar também essas rotas')), unlinked)]
							: [locked('Os efeitos são escolhidos por quem pode editar o mapa.')])
					];
				},
				sound: () => {
					const volume = el('input', {type: 'range', min: 0, max: 100, value: Math.round(this.sound.volume * 100), 'aria-label': 'Volume'});
					const listen = (name) => this.sound.preview(name, volume.value / 100);
					volume.addEventListener('change', () => { this.sound.save(this.sound.on, volume.value / 100); listen('blip'); });
					const choice = (event, label, hint) => {
						const select = el('select', {}, el('option', {value: 'none'}, 'Sem som'),
							Object.entries(RouteSound.SOUNDS).map(([value, one]) => el('option', {value, selected: value === draft[event]}, one.label)));
						select.addEventListener('change', () => { draft[event] = select.value; change(); listen(select.value); });
						return el('div', {class: 'bb-field'}, el('span', {}, label, hint && el('small', {}, hint)), el('div', {class: 'bb-sound'}, BbUi.menu(select, {label, play: listen}), button('▶ Ouvir', () => listen(select.value))));
					};
					const repeat = el('select', {}, Object.entries({0: 'Não repetir', 30: 'A cada 30 segundos', 60: 'A cada 1 minuto', 300: 'A cada 5 minutos'})
						.map(([value, label]) => el('option', {value, selected: +value === draft.repeat}, label)));
					repeat.addEventListener('change', () => { draft.repeat = +repeat.value; change(); });
					return [
						own('Som'), toggle('Tocar sons', 'Avisa quando uma rota cai ou volta', () => this.sound.on, (on) => { this.sound.save(on, volume.value / 100); this.drawSound(); }),
						this.field('Volume', volume),
						everyone('Som de cada aviso'),
						...(edit ? [
							choice('down', 'Rota caiu'),
							this.field('Repetir enquanto caída', BbUi.menu(repeat, {label: 'Repetir enquanto estiver caída'})),
							choice('lag', 'Entrega protegida fora do ar', 'Todos os caminhos caíram'),
							choice('back', 'Rota voltou'),
							choice('high', 'Uso alto ou alerta')
						] : [locked('Os sons são escolhidos por quem pode editar o mapa.')])
					];
				},
				tour: () => {
					const {tour} = this, say = (s) => s < 60 ? `${s} segundos` : `${Math.floor(s / 60)} min` + (s % 60 ? ` ${s % 60} s` : '');
					const time = el('input', {type: 'range', min: 5, max: 120, step: 5, 'aria-label': 'Tempo em cada enlace'});
					time.value = tour.seconds;
					const shown = el('b'), total = el('p', {class: 'bb-muted'}), n = this.tourRoutes().length;
					const draw = () => {
						shown.textContent = say(+time.value);
						time.setAttribute('aria-valuetext', shown.textContent);
						total.textContent = n ? `${plural(n, 'enlace', 'enlaces')} · a volta completa leva ${say((n + (tour.overview && n > 1 ? 1 : 0)) * time.value)}` : 'Nenhuma rota com porta vinculada nas camadas marcadas.';
					};
					time.addEventListener('input', draw);
					time.addEventListener('change', () => { tour.seconds = +time.value; tour.left = Math.min(tour.left, tour.seconds * 1000); this.saveTour(); });
					draw();
					const start = button(tour.on ? 'Parar tour' : 'Iniciar tour', () => {
						if (tour.on) { this.setTour(false); this.settings.show('tour'); return; }
						const go = () => this.setTour(true);
						if (this.guard(go)) go();
					}, '');
					start.disabled = !n;
					return [
						own('Tour pelos enlaces'), el('p', {class: 'bb-muted'}, 'Passa sozinho por cada rota com porta vinculada nas camadas marcadas. Se uma rota cair, o zoom na queda tem preferência.'),
						el('div', {class: 'bb-field'}, el('span', {}, 'Tempo em cada enlace'), el('div', {class: 'bb-time'}, time, shown)),
						toggle('Mostrar todos no fim', 'O mapa inteiro aparece no fim de cada volta', () => tour.overview, (on) => { tour.overview = on; this.saveTour(); draw(); }),
						toggle('Iniciar em tela cheia', 'Só o mapa na tela, como no F11. Esc para sair', () => tour.startFull, (on) => { tour.startFull = on; this.saveTour(); }),
						el('div', {class: 'bb-tour-start'}, start, total)
					];
				}
			};

			const close = () => {
				this.settings = null;
				if (!same(this.animation, animation)) { this.animation = animation; apply(); }
				this.mode = 'view';
				this.panel.hidden = true;
				this.panel.replaceChildren();
			};
			const save = button('Salvar para todos', () => {
				const {leave} = this;
				save.disabled = cancel.disabled = true;
				return this.saving(async () => {
					// Um de cada vez: se o segundo falhar, o primeiro já está salvo e não volta atrás.
					const next = {animation: clone(this.animation), sound: {...draft}};
					if (!same(next.animation, animation)) { await this.edit('save_animation', {animation: next.animation}); animation = next.animation; }
					if (!same(next.sound, sound)) { await this.edit('save_sound', {sound: next.sound}); this.soundConfig = sound = next.sound; }
					// Fechado no meio da gravação: vale o que foi gravado.
					if (this.settings === self) this.leave = leave;
					else { this.animation = animation; apply(); }
					this.drawSound();
					this.message('Salvo.');
				}).finally(footer);
			}, '');
			const cancel = button('Descartar', () => {
				this.animation = {...animation};
				Object.assign(draft, sound);
				apply();
				self.show(tab);
			});
			const note = el('span', {class: 'bb-muted', role: 'status'}), actions = el('div', {class: 'bb-actions'}, save, cancel, note);
			const footer = () => {
				const dirty = changed();
				actions.hidden = !edit || !dirty && !['motion', 'sound'].includes(tab);
				save.disabled = cancel.disabled = !dirty;
				note.textContent = dirty ? 'Mudanças não salvas' : 'Tudo salvo';
			};
			const change = () => { apply(); footer(); };
			const body = el('div', {class: 'bb-settings-body'});
			const head = (name, label) => ({label, node: icon(name)});
			const bar = BbUi.choices({kind: 'tabs', label: 'Configurações', value: tab, onchange: (value) => self.show(value),
				options: {map: head('map', 'Mapa'), motion: head('motion', 'Animação'), sound: head('sound', 'Sons'), tour: head('tour', 'Tour')}});
			const self = {
				sync: () => { for (const one of synced) one(); },
				show: (value) => {
					BbUi.closeMenu();
					this.settingsTab = tab = value;
					bar.set(value);
					synced.length = 0;
					body.replaceChildren(...tabs[value]().filter(Boolean));
					self.sync();
					footer();
					this.panel.scrollTop = 0;
				}
			};
			this.enter('form', 'settings', close, changed);
			this.settings = self;
			this.showPanel('Configurações', [bar, body, actions], close);
			this.panel.classList.add('bb-settings');
			self.show(tab);
		}

		/* ----- som ----- */

		/* Toca só na mudança de estado, um som por leitura: a queda tem preferência. */
		updateSound() {
			const events = new Set(), down = new Set();
			for (const id of this.shapes.keys()) {
				const state = this.stateOf(id);
				if (this.objects.get(id).type !== LINE || !state) continue;
				if (state === 'unknown') {
					if (this.known.get(id) === 'down') down.add(id);
					continue;
				}
				const old = this.known.get(id);
				this.known.set(id, state);
				if (state === 'down') {
					down.add(id);
					if (old !== 'down') {
						this.alarmed.add(id);
						// Na primeira leitura a rota já estava caída: só entra na repetição.
						if (old) events.add('down');
					}
				}
				else if (old === 'down') events.add('back');
				else if (state === 'high' && old === 'ok') events.add('high');
			}
			const quiet = !this.alarmed.size;
			for (const id of this.alarmed) if (!down.has(id)) this.alarmed.delete(id);
			this.lagDown = false;
			for (const group of this.groups) {
				if (!group.paths.flat().some(({route}) => this.shapes.has(route))) continue;
				const {state} = this.lagState(group), old = this.lagKnown.get(group.groupid);
				this.lagDown ||= state === 'down';
				if (state === 'unknown') continue;
				this.lagKnown.set(group.groupid, state);
				if (state === 'down' && old && old !== 'down') events.add('lag');
			}
			const event = ['lag', 'down', 'back', 'high'].find((name) => events.has(name) && this.soundConfig[name] !== 'none');
			if (event) this.sound.play(this.soundConfig[event]);
			if (event === 'down' || event === 'lag' || quiet || !this.lastAlarm) this.lastAlarm = Date.now();
			this.drawSound();
		}

		get repeating() {
			return this.sound.on && this.alarmed.size > 0 && this.soundConfig.repeat > 0 && this.soundConfig.down !== 'none';
		}

		repeatAlarm() {
			if (!this.repeating || Date.now() - this.lastAlarm < this.soundConfig.repeat * 1000) return;
			this.lastAlarm = Date.now();
			this.sound.play(this.lagDown && this.soundConfig.lag !== 'none' ? this.soundConfig.lag : this.soundConfig.down);
		}

		/* Para de repetir o som das quedas atuais. Uma queda nova volta a tocar. */
		silence() {
			this.alarmed.clear();
			this.drawSound();
		}

		drawSound() {
			const on = !!this.sound?.on, blocked = on && this.sound.blocked;
			this.setToggle(this.soundLink, on, 'Som: ' + (!on ? 'desligado' : blocked ? 'clique para liberar' : 'ligado'), false);
			this.soundLink.classList.toggle('bb-blocked', blocked);
			this.soundLink.lastChild.textContent = blocked ? 'Liberar som' : 'Som';
			this.muteButton.hidden = !this.repeating;
		}

		/* ----- animação ----- */

		setMotion(on, save = true) {
			this.anim.enabled = on;
			this.settings?.sync();
			if (save) try { localStorage.setItem('bbmap.motion', on ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
			for (const id of this.shapes.keys()) this.style(id);
			this.anim.draw();
			this.anim.start();
		}

		/* Efeito que vale agora para a rota, ou null se ela fica parada. */
		motionOf(id) {
			const object = this.objects.get(id), state = this.stateOf(id);
			if (!object || object.type !== LINE || state === 'unknown' || !this.animation) return null;
			const cfg = this.animation;
			// Sem porta vinculada não há estado: só se move se isso for pedido no painel.
			if (!state && !cfg.unlinked) return null;
			return cfg[state === 'down' ? 'down' : 'up'] === 'none' ? null : cfg;
		}

		syncAnimation() {
			const routes = [];
			for (const [id, shape] of this.shapes) {
				const cfg = this.map.hasLayer(shape) && !this.dimmed(id) && this.motionOf(id);
				if (!cfg) continue;
				const object = this.objects.get(id), state = this.stateOf(id);
				const utils = (this.status[id]?.links || []).flatMap((link) => ['a', 'b'].map((side) => link[side]?.util || 0));
				const lane = this.drawn?.get(id);
				routes.push({id, geom: lane || object.geom, width: object.width + (id === this.focus.current ? 4 : 0), color: STATES[state]?.color || object.color, down: state === 'down',
					// Na faixa, a animação fica menor para não cobrir a rota do lado.
					util: Math.max(0, ...utils), cfg: lane ? {...cfg, size: Math.min(cfg.size, 1)} : cfg});
			}
			this.anim.set(routes);
		}

		/* Título de uma parte das configurações, dizendo para quem ela vale. */
		settingHead(title, scope) { return el('div', {class: 'bb-set-head'}, el('h5', {}, title), el('small', {}, scope)); }

		/* Campos da animação, com prévia. Altera "cfg" direto e avisa em onchange. */
		animationFields(cfg, onchange) {
			const pick = (kind, field, label, options) => BbUi.choices({kind, label, value: String(cfg[field]),
				options: Object.fromEntries(Object.entries(options).map(([value, option]) => [value, typeof option === 'string' ? {label: option} : option])),
				onchange: (value) => { cfg[field] = field === 'size' ? +value : value; update(); onchange(); }});
			// Cada cartão mostra o próprio efeito em movimento.
			const effects = (field, label, options) => pick('cards', field, label, Object.fromEntries(Object.entries(options).map(([value, text]) => {
				const canvas = el('canvas', {'aria-hidden': 'true'}), down = field === 'down';
				RouteAnimation.preview(canvas, () => ({cfg: {...cfg, [field]: value, size: 1}, down, util: 40, width: 4, color: down ? STATES.down.color : STATES.ok.color}), 82, 34);
				return [value, {label: text, node: canvas}];
			})));
			const color = BbUi.palette({label: 'Cor da animação', value: cfg.color, onchange: (value) => { cfg.color = value; onchange(); },
				colors: {'#ffffff': 'Branco', '#ffe14d': 'Amarelo', '#ff9f1c': 'Laranja', '#ff5fa2': 'Rosa', '#4dd8ff': 'Azul-claro', '#1f2c33': 'Preto'}});
			const dir = pick('segments', 'dir', 'Sentido', {ab: {label: '→ Ida', title: 'Sentido do desenho'}, ba: {label: '← Volta', title: 'Sentido contrário'}, both: {label: '⇄ Os dois', title: 'Dois sentidos'}});
			const speed = this.field('Velocidade', pick('segments', 'speed', 'Velocidade', {slow: 'Lenta', normal: 'Normal', fast: 'Rápida', traffic: {label: 'Tráfego', title: 'Conforme o tráfego da porta'}}));
			const dirField = this.field('Sentido', dir), colorField = this.field('Cor da animação', color);
			const downSpeed = this.field('Velocidade', pick('segments', 'down_speed', 'Velocidade da rota caída', {slow: 'Lenta', normal: 'Normal', fast: 'Rápida'}));
			const update = () => {
				speed.hidden = cfg.up === 'none';
				dirField.hidden = ['none', 'glow'].includes(cfg.up);
				colorField.hidden = ['none', 'glow'].includes(cfg.up);
				downSpeed.hidden = cfg.down === 'none';
			};
			const preview = (down) => {
				const canvas = el('canvas', {class: 'bb-preview', 'aria-hidden': 'true'});
				RouteAnimation.preview(canvas, () => ({cfg, down, util: 40, width: 5, color: down ? STATES.down.color : STATES.ok.color}), 424, 46);
				return canvas;
			};
			const node = el('div', {},
				this.settingHead('Rota no ar', 'Para todos os usuários'), preview(false),
				effects('up', 'Efeito da rota no ar', {dots: 'Luzes', arrows: 'Setas', dash: 'Feixes', glow: 'Brilho', none: 'Parada'}),
				speed, dirField, colorField,
				this.settingHead('Rota caída', 'Para todos os usuários'), preview(true),
				effects('down', 'Efeito da rota caída', {blink: 'Piscar', pulse: 'Pulsar', rings: 'Ondas', dash: 'Traço', none: 'Parada'}),
				downSpeed,
				this.settingHead('Nas duas', 'Para todos os usuários'),
				this.field('Tamanho', pick('segments', 'size', 'Tamanho dos efeitos', {1: 'Pequeno', 2: 'Médio', 3: 'Grande'}))
			);
			update();
			return node;
		}

		shape(object) {
			if (object.type === POINT) {
				const point = L.circleMarker(object.geom, {radius: 7}), own = point._containsPoint;
				// Aceita o mouse até um pouco fora da bolinha. Com dois hosts colados, vale o mais perto.
				point._containsPoint = (at) => {
					if (this.mode !== 'view') return own.call(point, at);
					const far = at.distanceTo(point._point);
					return far <= REACH && ![...this.shapes.values()].some((other) => other !== point && other._point && other._map && at.distanceTo(other._point) < far);
				};
				// POP é redondo e datacenter é quadrado. Dentro vai a quantidade de equipamentos, se for mais de um, ou o sinal do tipo.
				const draw = point._updatePath;
				point._updatePath = () => {
					const now = this.objects.get(object.objectid) || object, kind = this.kindOf(now), count = this.hostsOf(now).length, {_ctx: ctx, _drawing: drawing} = point._renderer;
					if (!drawing || point._empty()) return;
					const {x, y} = point._point, r = point._radius;
					if (kind === 'dc') {
						ctx.beginPath();
						if (ctx.roundRect) ctx.roundRect(x - r, y - r, r * 2, r * 2, 3); else ctx.rect(x - r, y - r, r * 2, r * 2);
						point._renderer._fillStroke(ctx, point);
					}
					else draw.call(point);
					if (kind === 'other' && count < 2) return;
					ctx.save();
					ctx.globalAlpha = point.options.fillOpacity;
					ctx.fillStyle = this.stateOf(object.objectid) === 'high' ? '#1f2c33' : '#fff';
					if (count < 2) {
						if (kind === 'dc') for (const row of [-4, -1, 2]) ctx.fillRect(x - 4.5, y + row, 9, 2);
						else { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
						ctx.restore();
						return;
					}
					ctx.font = 'bold 11px Arial, sans-serif';
					ctx.textAlign = 'center';
					ctx.textBaseline = 'middle';
					ctx.fillText(count, point._point.x, point._point.y + .5);
					ctx.restore();
				};
				return point;
			}
			if (object.type === SERVICE) {
				const arcs = this.arcsOf(object);
				const spots = arcs.map((arc) => BbService.spots([arc]));
				if (BbService.isMesh(object)) spots.center = [arcs[0][0], ...spots.flatMap((list) => list.slice(-4))];
				this.labelSpots.set(object.objectid, spots);
				return L.featureGroup(arcs.map((arc) => this.nearestFirst(L.polyline(arc))));
			}
			if (object.type !== LINE) return L.polygon(object.geom.map((ring) => [ring]));
			const line = this.nearestFirst(L.polyline(object.geom));
			line.casing = L.polyline(object.geom, {pane: 'bbcasing', renderer: this.casings, interactive: false, color: this.casingColor});
			// O contorno entra e sai do mapa junto com a rota.
			return line.on('add', () => line.casing.addTo(this.map)).on('remove', () => line.casing.remove());
		}

		/* Tipo do local. Ponto antigo, de antes dos tipos: com equipamento é POP. */
		kindOf(object) { return object.info?.place || (this.hostsOf(object).length ? 'pop' : 'other'); }

		/* Equipamentos de um local. O primeiro é o principal. */
		hostsOf(object) {
			return object?.hosts || (object?.hostid ? [{hostid: object.hostid, host_name: object.host_name, u: object.u, r: object.r}] : []);
		}

		/* Racks de um local. O primeiro tem id vazio e fica em info.frame; os outros, em info.racks. */
		racksOf(object) {
			const {frame, racks = []} = object?.info || {};
			return [{...frame, id: ''}, ...racks].map((rack, i) => ({...BbDevice.RACK, ...rack, name: rack.name || `Rack ${i + 1}`}));
		}

		/* Rack de um equipamento ou de uma peça. Rack que não existe mais vale como o primeiro. */
		rackOf(object, id) { return object?.info?.racks?.some((rack) => rack.id === id) ? id : ''; }

		/* Grava o U e o rack de alguns equipamentos e peças: Map(hostid ou "piece:id" => {id do rack, u}). Os outros ficam onde estão, também os que esta pessoa não pode ver. */
		async saveSeats(place, seats) {
			const now = this.objects.get(place.objectid) || place, rack = {}, spot = {};
			for (const {hostid, u: old, r} of this.hostsOf(now)) {
				const {id, u} = seats.get(hostid) || {id: this.rackOf(now, r), u: old};
				if (u != null) rack[hostid] = u;
				if (id) spot[hostid] = id;
			}
			const pieces = (now.info?.pieces || []).map(({rack: from, ...piece}) => {
				const {id, u} = seats.get('piece:' + piece.id) || {id: this.rackOf(now, from), u: piece.u};
				return {...piece, u, ...id && {rack: id}};
			});
			await this.edit('save_info', {objectid: place.objectid, info: {rack, spot, pieces}});
			// O mesmo aqui, sem esperar a próxima leitura do mapa.
			const kept = this.objects.get(place.objectid);
			if (!kept) return;
			kept.info = {...kept.info, pieces};
			for (const host of kept.hosts || [kept]) {
				host.u = rack[host.hostid] ?? null;
				if (spot[host.hostid]) host.r = spot[host.hostid]; else delete host.r;
			}
		}

		/* U livre mais alto de um rack, pelo que está guardado. Quem não tem U informado não conta. */
		freeUnit(object, pieces, id, size) {
			const rack = this.racksOf(object).find((one) => one.id === id);
			const taken = [...this.hostsOf(object).filter((host) => host.u && this.rackOf(object, host.r) === id).map(({u}) => ({u, size: 1})), ...pieces.filter((piece) => this.rackOf(object, piece.rack) === id)];
			for (let u = rack.size - size + 1; u > 0; u--) if (!taken.some((one) => u < one.u + one.size && one.u < u + size)) return u;
			throw new Error(`Não há espaço livre no ${rack.name}.`);
		}

		/* Pior situação dos equipamentos de um rack. */
		rackState(object, id) {
			const states = this.hostStates(object).filter((host) => this.rackOf(object, host.r) === id).map(({state}) => state);
			return ['down', 'high', 'ok'].find((state) => states.includes(state)) || 'unknown';
		}

		hostStates(object) {
			const status = this.status[object.objectid];
			return this.hostsOf(object).map((host) => {
				const now = status?.hosts?.[host.hostid] || (object.hosts ? null : status);
				return {...host, state: STATES[now?.state] ? now.state : 'unknown', problems: now?.problems || []};
			});
		}

		/* O local onde este host está, se houver. */
		placeOf(hostid) {
			return [...this.objects.values()].find((object) => object.type === POINT && this.hostsOf(object).some((host) => String(host.hostid) === String(hostid)));
		}

		stateOf(id) {
			return this.status[id]?.state;
		}

		style(id) {
			const object = this.objects.get(id), shape = this.shapes.get(id);
			if (!object || !shape) return;
			if (object.type === SERVICE) { this.styleService(id); return; }
			const state = STATES[this.stateOf(id)];
			const active = id === this.selected || this.multi.has(id) || !!this.lag && this.lagRoutes(this.lag).includes(id);
			const color = active && this.mode === 'multi' ? '#b100cd' : state ? state.color : object.color;
			if (object.type === POINT) {
				shape.setStyle({radius: this.hostsOf(object).length > 1 || this.kindOf(object) === 'dc' ? 10 : this.kindOf(object) === 'pop' ? 8 : 7, color: active ? '#111' : '#fff', weight: active ? 3 : 1.5, fillColor: color, fillOpacity: this.dimmed(id) ? 0.3 : 1, opacity: this.dimmed(id) ? 0.3 : 1});
				return;
			}
			const down = this.stateOf(id) === 'down';
			const effect = down && this.anim.enabled ? this.motionOf(id)?.down : null;
			shape.setStyle({
				color, weight: object.width + (active || id === this.focus.current ? 4 : 0), opacity: this.dimmed(id) ? 0.2 : effect === 'blink' ? 0.25 : state || active || shape.casing ? 1 : 0.75,
				dashArray: down && (!effect || effect === 'rings') ? '10 8' : null, fillOpacity: 0.15
			});
			// A rota caída fica sem contorno: ele encheria os vãos do tracejado e sujaria o vermelho quando ela pisca.
			shape.casing?.setStyle({weight: shape.options.weight + 2, opacity: down ? 0 : this.dimmed(id) ? 0.1 : 0.85});
			if (this.stateOf(id) === 'down' || active) { shape.bringToFront(); this.liftPoints(); }
		}

		/* Cartão que aparece ao passar o mouse. */
		tooltip(id, arc) {
			const object = this.objects.get(id), status = this.status[id], state = STATES[status?.state];
			if (!object) return el('div');
			if (object.type === SERVICE) return arc !== undefined && object.geom.length > 1 ? this.arcTip(object, arc) : this.serviceTip(object);
			if (object.type === POINT && this.hostsOf(object).length) return this.hostTip(object, status);
			const facts = [object.type === LINE && km(object.length_m), object.grp && lastFolder(object.grp)].filter(Boolean).join(' · ');
			const links = object.links.map((link, index) => this.tipLink(link, status?.links?.[index]));
			const alerts = [...new Set([...(status?.problems || []), ...(status?.links || []).flatMap((link) => ['a', 'b'].flatMap((side) => link[side]?.problems || []))]
				.map((problem) => problem.name.replace(/\s*\(\s*\)/g, '')))];
			return el('div', {class: 'bb-tip' + (links.length ? ' bb-tip-route' : '')},
				el('div', {class: 'bb-tip-top', style: state ? `--chip: ${state.color}` : ''},
					el('div', {class: 'bb-tip-head'}, el('strong', {}, object.name), state && el('span', {class: 'bb-chip'}, state.label)),
					facts && el('div', {class: 'bb-muted'}, facts)),
				links.slice(0, 2),
				links.length > 2 && el('div', {class: 'bb-tip-part bb-muted'}, `Mais ${plural(links.length - 2, 'vínculo', 'vínculos')}. Clique para ver.`),
				this.groupsOf(id).map((group) => this.lagLine(group, 'bb-tip-part')),
				object.type === LINE && !links.length && el('div', {class: 'bb-tip-part bb-muted'}, 'Nenhuma porta vinculada'),
				alerts.length > 0 && el('ul', {class: 'bb-tip-part bb-tip-alerts'}, alerts.slice(0, 3).map((name) => el('li', {}, name)),
					alerts.length > 3 && el('li', {}, `e mais ${alerts.length - 3}`)));
		}

		alertLines(problems) {
			return problems.map((one) => el('div', {class: 'bb-tip-alert'}, one.level && el('span', {class: 'bb-device-level', style: 'background:' + one.color}, one.level),
				el('span', {}, one.name.replace(/\s*\(\s*\)/g, ''), (one.age !== undefined || one.host) && el('small', {class: 'bb-muted'}, [one.host, one.age !== undefined && 'há ' + span(one.age)].filter(Boolean).join(' · ')))));
		}

		/* Cartão de um host: os alertas dele e as rotas que passam por ele, da pior para a melhor. */
		hostTip(object, status) {
			const LABELS = {ok: 'Sem alertas', high: 'Com alerta', down: 'Com problema'}, hosts = this.hostStates(object), many = hosts.length > 1;
			const state = status && (LABELS[status.state] ? status.state : 'unknown'), problems = hosts.flatMap((host) => host.problems.map((one) => ({...one, ...many && {host: host.host_name}}))).sort((a, b) => b.severity - a.severity);
			const model = window.BbDevice?.MODELS[this.devices[hosts[0].hostid]]?.label, host = hosts[0].host_name || 'Host sem acesso';
			const facts = [PLACES[this.kindOf(object)], ...many ? [`${hosts.length} equipamentos`] : [host !== object.name && host, model], object.grp && lastFolder(object.grp)].filter(Boolean).join(' · ');
			const routes = [...this.objects.values()].filter(({type}) => type === LINE).map((route) => {
				const ends = route.links.flatMap((link, index) => ['a', 'b'].filter((side) => link[side] && hosts.some(({hostid}) => String(link[side].hostid) === String(hostid))).map((side) => this.status[route.objectid]?.links?.[index]?.[side] || {}));
				return ends.length && {route, ends, state: STATES[this.stateOf(route.objectid)] ? this.stateOf(route.objectid) : 'unknown'};
			}).filter(Boolean).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.route.name.localeCompare(b.route.name, 'pt-BR', {numeric: true}));
			const more = (list, max) => list.length > max && el('div', {class: 'bb-muted'}, `e mais ${list.length - max}`);
			const traffic = ({ends, state}) => {
				const flows = ends.filter((end) => end.in || end.out);
				if (state === 'down') return 'Caída';
				return ends.length > 1 ? `${ends.length} portas ${many ? 'neste local' : 'neste host'}` : flows.length ? [flows[0].in && '↓ ' + flows[0].in, flows[0].out && '↑ ' + flows[0].out].filter(Boolean).join('  ') : 'Sem dado de tráfego';
			};
			return el('div', {class: 'bb-tip bb-tip-host'},
				el('div', {class: 'bb-tip-top'},
					el('div', {class: 'bb-tip-head'}, el('strong', {}, object.name), state && el('span', {class: 'bb-tip-state'}, el('i', {style: 'background:' + STATES[state].color}), LABELS[state] || STATES[state].label)),
					facts && el('div', {class: 'bb-muted'}, facts)),
				many && el('div', {class: 'bb-tip-part'}, el('div', {class: 'bb-tip-title'}, 'Equipamentos', el('span', {}, String(hosts.length))),
					hosts.slice(0, 6).map((one) => el('div', {class: 'bb-tip-route-line'}, el('i', {style: 'background:' + STATES[one.state].color}), el('span', {}, one.host_name || 'Host sem acesso'),
						el('small', {class: 'bb-muted'}, [window.BbDevice?.MODELS[this.devices[one.hostid]]?.label, one.problems.length ? plural(one.problems.length, 'alerta', 'alertas') : LABELS[one.state] || STATES[one.state].label].filter(Boolean).join(' · ')))), more(hosts, 6)),
				problems.length > 0 && el('div', {class: 'bb-tip-part'}, el('div', {class: 'bb-tip-title'}, 'Alertas', el('span', {}, String(problems.length))),
					this.alertLines(problems.slice(0, 3)), more(problems, 3)),
				routes.length > 0 && el('div', {class: 'bb-tip-part'}, el('div', {class: 'bb-tip-title'}, 'Rotas', el('span', {}, String(routes.length))),
					routes.slice(0, 3).map((one) => el('div', {class: 'bb-tip-route-line'}, el('i', {style: 'background:' + STATES[one.state].color}), el('span', {}, one.route.name), el('small', {class: 'bb-muted'}, traffic(one)))), more(routes, 3)),
				el('div', {class: 'bb-tip-foot bb-muted'}, hosts.some(({host_name}) => host_name) ? 'Clique para abrir o rack' : 'Clique para ver os detalhes'));
		}

		/* Download e upload de uma porta, com a miniatura das últimas horas. */
		flowTiles(end) {
			const flow = (role, label) => {
				const chart = BbSpark.node();
				return {chart, node: el('div', {class: 'bb-flow-' + role}, el('span', {class: 'bb-muted'}, label), el('b', {}, end[role] || '–'), chart)};
			};
			const flows = {in: flow('in', '↓ Download'), out: flow('out', '↑ Upload')};
			if (end.itemids?.in || end.itemids?.out) this.drawSparks(flows, end.itemids);
			return el('div', {class: 'bb-tip-flow'}, flows.in.node, flows.out.node);
		}

		/* order: de que lado o tráfego pode ser lido, por preferência. */
		tipLink(link, status, order = ['a', 'b']) {
			// A mesma porta nos dois lados aparece uma vez só.
			const same = link.a && link.b && link.a.hostid !== undefined && link.a.hostid === link.b.hostid && link.a.port === link.b.port;
			const sides = ['a', 'b'].filter((side) => link[side] && !(same && side === 'b'));
			const from = order.find((side) => sides.includes(side) && (status?.[side]?.in || status?.[side]?.out)), end = status?.[from];
			const states = sides.map((side) => status?.[side]?.state || 'unknown');
			const state = ['down', 'high', 'unknown', 'ok'].find((name) => states.includes(name));

			return el('div', {class: 'bb-tip-part'},
				end && this.flowTiles(end),
				end?.util !== undefined && this.useBar(end),
				el('div', {class: 'bb-tip-ends' + (state === 'down' ? ' bb-tip-cut' : ''), style: '--rail:' + STATES[state].color}, sides.map((side) => {
					const now = status?.[side], age = now?.state === 'unknown' && now.age ? Math.round(now.age / 60) : 0;
					const light = [['RX', now?.rx], ['TX', now?.tx]].filter(([, value]) => value);
					return el('div', {class: 'bb-tip-end'},
						el('i', {style: 'background:' + (STATES[now?.state] || STATES.unknown).color}),
						el('b', {}, link[side].host_name || 'Host sem acesso'),
						el('div', {class: 'bb-tip-light'},
							link[side].port && el('span', {class: 'bb-muted'}, portName(link[side], now)),
							light.map(([name, value]) => el('span', {}, el('small', {}, name), ' ' + value))),
						now?.rx_loss !== undefined && el('div', {class: 'bb-loss'}, `Sinal ${now.rx_loss.toLocaleString('pt-BR')} dB abaixo do normal`),
						age > 0 && el('div', {class: 'bb-muted'}, `Último dado há ${age < 120 ? age + ' min' : age < 2880 ? Math.round(age / 60) + ' h' : Math.round(age / 1440) + ' dias'}`));
				})),
				end && sides.length > 1 && el('div', {class: 'bb-muted bb-tip-from'}, `Tráfego visto de ${link[from].host_name || 'um dos lados'}`));
		}

		/* Miniaturas das últimas 6 horas. Só busca se o mouse parar na rota, e guarda por um minuto. */
		drawSparks(flows, {in: input, out: output}) {
			const ids = Object.fromEntries(Object.entries({in: input, out: output}).filter(([, id]) => id)), key = JSON.stringify(ids);
			this.sparks ??= new Map();
			const draw = (data) => { for (const role of ['in', 'out']) BbSpark.draw(flows[role].chart, data[role], data.from, data.to); };
			const saved = this.sparks.get(key);
			if (saved?.data) draw(saved.data);
			if (saved && Date.now() - saved.time < 60000) { if (!saved.data) saved.wait.then((data) => data && draw(data)); return; }
			setTimeout(() => {
				if (!flows.in.chart.isConnected) return;
				// Sem miniatura o cartão continua completo: não vale interromper com um erro.
				const next = {time: Date.now(), data: saved?.data, wait: this.request('bbmap.history', {...ids, hours: 6}).catch(() => null)};
				this.sparks.set(key, next);
				next.wait.then((data) => { if (data) { next.data = data; draw(data); } });
			}, 180);
		}

		fit(ids, side = 40) {
			const bounds = L.latLngBounds([]);
			for (const id of ids) {
				if (this.shapes.has(id)) bounds.extend(this.boundsOf(id));
			}
			if (bounds.isValid()) this.map.fitBounds(bounds, {paddingTopLeft: [40, 40], paddingBottomRight: [side, 40], maxZoom: 16, animate: false});
		}

		/* ----- lista ----- */

		renderSummary() {
			const count = {};
			let total = 0;
			for (const [id, object] of this.objects) {
				if (object.type !== LINE) continue;
				total++;
				const state = this.stateOf(id);
				if (state) count[state] = (count[state] || 0) + 1;
			}
			const names = {down: ['caída', 'caídas'], high: ['em alerta', 'em alerta'], ok: ['no ar', 'no ar'], unknown: ['sem dado', 'sem dado']};
			this.total.textContent = total ? plural(total, 'rota', 'rotas') : 'Nenhuma rota';
			const known = Object.values(count).reduce((sum, n) => sum + n, 0);
			this.summary.hidden = !known;
			for (const [state, node] of Object.entries(this.stats)) {
				const n = count[state] || 0, text = names[state][n === 1 ? 0 : 1];
				node.hidden = state === 'unknown' && !n;
				node.disabled = !n;
				node.firstChild.textContent = n;
				node.lastChild.textContent = text[0].toUpperCase() + text.slice(1);
				node.title = n ? `Ver na lista: ${n} ${text}` : '';
			}
			this.share.replaceChildren(...Object.keys(this.stats).filter((state) => count[state]).map((state) => el('i', {style: `flex: ${count[state]}; background: ${STATES[state].color}`})));
			// Com o painel recolhido, o botão de abrir continua avisando.
			const bad = ['down', 'high'].filter((state) => count[state]);
			this.badges.replaceChildren(...bad.map((state) => el('span', {}, el('i', {style: 'background:' + STATES[state].color}), String(count[state]))));
			this.openSide.title = 'Mostrar painel de rotas' + (bad.length ? ': ' + bad.map((state) => `${count[state]} ${names[state][count[state] === 1 ? 0 : 1]}`).join(', ') : '');
			this.openSide.setAttribute('aria-label', this.openSide.title);
		}

		/* Mostra na lista as rotas de uma situação. As que estão em pastas ficam na pasta delas. */
		goState(state) {
			const input = this.side.querySelector('.bb-search input');
			this.search = input.value = '';
			for (const key of ['routes', 'state-' + state]) if (this.folded.has(key)) this.fold(key);
			for (const object of this.objects.values()) {
				if (object.type === LINE && this.stateOf(object.objectid) === state && this.lines.filter(({layerid}) => layerid === object.layerid).length > 1) {
					this.open.add(object.layerid);
					if (object.grp) this.open.add(object.layerid + '/' + object.grp);
				}
			}
			this.setList('routes');
			const row = this.tree.querySelector(`[data-state=${state}]`);
			if (row) this.tree.scrollTop += row.getBoundingClientRect().top - this.tree.getBoundingClientRect().top;
		}

		setList(name) {
			this.list = name;
			try { localStorage.setItem('bbmap.list', name); } catch (e) { /* sem armazenamento local */ }
			this.tree.scrollTop = 0;
			this.renderTree();
		}

		/* Abas da lista. A bolinha avisa que há algo caído ou em alerta numa aba que não está aberta. */
		drawLists(names) {
			const worst = (states) => states.includes('down') ? 'down' : states.some((state) => state === 'high') ? 'high' : null;
			const lags = {down: 'down', partial: 'high', tight: 'high'}, routes = [...this.objects.values()].filter(({type}) => type === LINE);
			const about = {
				routes: ['route', 'Enlaces', routes.length, () => worst(routes.map(({objectid}) => this.stateOf(objectid)))],
				services: ['services', 'Serviços', this.services.length, () => worst(this.services.map((object) => { const {down} = this.serviceNow(object); return down.some(Boolean) ? 'down' : ''; }))],
				lag: ['shield', 'Protegidos', this.groups.length, () => worst(this.groups.map((group) => lags[this.lagState(group).state]))]
			};
			const focused = this.lists.contains(document.activeElement);
			const options = Object.fromEntries(names.map((name) => {
				const [picture, label, count, state] = about[name], bad = state();
				return [name, {label, title: `${label}: ${count}` + (bad ? bad === 'down' ? ', com queda' : ', com alerta' : ''), node: el('span', {class: 'bb-list-top'}, icon(picture), el('b', {}, String(count)), bad && el('i', {style: 'background:' + STATES[bad].color}))}];
			}));
			this.lists.hidden = names.length < 2;
			const bar = BbUi.choices({kind: 'tabs', label: 'Lista', value: this.list, onchange: (name) => this.setList(name), options});
			bar.style.gridTemplateColumns = `repeat(${names.length}, 1fr)`;
			this.lists.replaceChildren(bar);
			if (focused) bar.querySelector('[aria-checked=true]')?.focus();
		}

		renderTree() {
			this.renderSummary();
			const scroll = this.tree.scrollTop, edit = this.config.can_edit, multi = this.mode === 'multi';
			const parts = {routes: () => this.routeTree(), services: () => this.serviceTree(), lag: () => this.lagTree()};
			if (this.search && !multi) {
				// A busca olha as três listas de uma vez.
				this.lists.hidden = true;
				const nodes = Object.entries({routes: 'Enlaces e locais', services: 'Serviços', lag: 'Enlaces protegidos'}).flatMap(([name, label]) => {
					const found = parts[name]();
					return found.length ? [el('div', {class: 'bb-list-head'}, label), ...found] : [];
				});
				this.tree.replaceChildren(...(nodes.length ? nodes : [el('div', {class: 'bb-note'}, 'Nada encontrado.')]));
			}
			else {
				const names = ['routes', ...(!multi && (edit || this.services.length) ? ['services'] : []), ...(!multi && (edit || this.groups.length) ? ['lag'] : [])];
				const shown = names.includes(this.list) ? this.list : 'routes';
				this.drawLists(names);
				this.tree.replaceChildren(...parts[shown]());
			}
			this.tree.scrollTop = scroll;
		}

		/* Olho aberto ou riscado: mostra ou esconde no mapa. */
		eye(on, label, change) {
			const title = `${on ? 'Esconder do' : 'Mostrar no'} mapa: ${label}`;
			return el('button', {type: 'button', class: 'bb-eye', title, 'aria-label': title, 'aria-pressed': String(on), onclick: change}, icon(on ? 'eye' : 'hidden'));
		}

		/* Linha de cima de cada aba: quantos há, criar novo e esconder ou mostrar todos. */
		listTools(text, create, eye) {
			return el('div', {class: 'bb-list-tools'}, el('span', {class: 'bb-muted'}, text),
				create && el('button', {type: 'button', class: 'bb-new', onclick: () => this.guard(create[1]) && create[1]()}, icon('plus'), create[0]), eye);
		}

		/* Rota sem problema: uma linha só, com o uso à direita. Os botões tomam o lugar do uso com o mouse em cima. */
		slimRow({name, color, label, info, util, note = '', check = '', on, faded, onclick, side = []}) {
			const use = util === undefined ? '' : `${Math.round(util)}%`;
			return el('div', {class: 'bb-entry bb-slim' + (on ? ' bb-on' : '') + (faded ? ' bb-hidden' : ''), style: `--state: ${color}`},
				el('button', {type: 'button', class: 'bb-entry-main', title: [name, info, use && 'Uso: ' + use, check && CHECK].filter(Boolean).join('\n'), 'aria-label': [name, label, info, use && 'uso ' + use].filter(Boolean).join(', '), onclick},
					el('span', {class: 'bb-entry-name'}, name), el('span', {class: 'bb-entry-num' + (check ? ' bb-entry-check' : '')}, check || note || use)),
				side.some(Boolean) && el('div', {class: 'bb-entry-tools'}, side));
		}

		/* Linha da lista: bolinha com a cor do estado, nome, uma linha de detalhes e, à direita, os botões. */
		row({name, color, state = '', label = '', bad = false, badge = null, check = '', info = '', util, on = false, faded = false, title = name, onclick, side = []}) {
			return el('div', {'data-state': state, class: 'bb-entry' + (on ? ' bb-on' : '') + (faded ? ' bb-hidden' : ''), style: `--state: ${color}`},
				el('button', {type: 'button', class: 'bb-entry-main', title, 'aria-label': [name, label, info].filter(Boolean).join(', '), onclick},
					el('span', {class: 'bb-entry-name'}, badge, name),
					(bad || info || check) && el('span', {class: 'bb-entry-info'}, bad && el('b', {}, label), info && el('span', {}, info), check && el('span', {class: 'bb-entry-check', title: CHECK}, check)),
					util !== undefined && el('span', {class: 'bb-entry-use', title: `Uso: ${util.toLocaleString('pt-BR')}%`}, el('i', {style: `width: ${Math.min(100, Math.max(1, util))}%; background: ${util >= 80 ? STATES.high.color : STATES.ok.color}`}))),
				side);
		}

		/* "titled": já está debaixo do título da situação, que não precisa ser repetida na linha. */
		routeRow(object, side = [], faded = false, titled = false) {
			const id = object.objectid, state = STATES[this.stateOf(id)], bad = !!state && state !== STATES.ok;
			const slim = !this.search && state !== STATES.down && state !== STATES.high;
			const ends = (this.status[id]?.links || []).flatMap((link) => ['a', 'b'].map((one) => link[one])).filter(Boolean);
			const flow = ends.map((end) => BbService.flow(end)).find(Boolean), utils = ends.map(({util}) => util).filter((util) => util !== undefined);
			return this[slim ? 'slimRow' : 'row']({name: object.name, state: this.stateOf(id) || '', color: state?.color || object.color, label: state?.label || 'Sem porta vinculada', bad: bad && !titled, note: bad && !titled ? state.label : '', faded, side,
				info: [km(object.length_m), flow].filter(Boolean).join(' · '), util: utils.length ? Math.max(...utils) : undefined,
				check: this.wrongWires(object).length ? 'Conferir portas' : '', on: id === this.selected || this.multi.has(id), onclick: () => this.onObjectClick(id, true)});
		}

		/* Pontos e áreas ficam numa linha simples, abaixo da rota ou dentro da pasta. */
		plainItem(object) {
			const id = object.objectid;
			return el('button', {type: 'button', class: 'bb-item' + (id === this.selected ? ' bb-on' : ''), title: object.name, onclick: () => this.onObjectClick(id, true)},
				el('i', {class: object.type === POINT ? 'bb-dot' : 'bb-box', style: 'background:' + (STATES[this.stateOf(id)]?.color || object.color)}), el('span', {}, object.name));
		}

		routeTree() {
			const edit = this.config.can_edit, multi = this.mode === 'multi', nodes = [];
			const rank = (object) => ({down: 0, high: 1}[this.stateOf(object.objectid)] ?? 2);
			const byState = (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'pt-BR', {numeric: true});
			const inLayer = new Map(this.layers.map(({layerid}) => [layerid, []]));
			for (const object of this.objects.values()) inLayer.get(object.layerid)?.push(object);
			const list = this.layers.map((layer) => {
				const all = inLayer.get(layer.layerid), match = this.search ? all.filter((o) => (o.name + ' ' + o.grp).toLowerCase().includes(this.search)) : all;
				return {layer, all, match, lines: all.filter(({type}) => type === LINE)};
			});
			// O que tem problema sobe; o resto fica na ordem de sempre.
			const worst = new Map(list.map(({layer, lines}) => [layer, Math.min(2, ...lines.map(rank))]));
			list.sort((a, b) => worst.get(a.layer) - worst.get(b.layer));

			// Camadas de uma rota só ficam juntas por situação; as pastas vêm depois, e antes das rotas no ar se tiverem problema.
			const byKind = {down: [], high: [], ok: [], unknown: [], none: []}, folders = [[], []];
			for (const {layer, all, match, lines} of list) {
				if (this.search && !match.length) continue;
				const key = layer.layerid, open = !!this.search || this.open.has(key), seen = layer.visible == 1;
				const tools = [
					this.eye(seen, layer.name, () => { layer.visible = seen ? 0 : 1; this.drawAll(); this.renderTree(); }),
					edit && !multi && el('button', {type: 'button', class: 'bb-eye', title: `Editar a camada: ${layer.name}`, 'aria-label': `Editar a camada: ${layer.name}`, onclick: () => this.guard(() => this.layerForm(layer)) && this.layerForm(layer)}, icon('more'))
				];
				const folded = (label) => el('button', {type: 'button', class: 'bb-eye', title: label, 'aria-label': label, 'aria-expanded': String(open), onclick: () => this.flip(key)}, icon(open ? 'close' : 'open'));

				// Camada de uma rota só: a rota já diz tudo, sem repetir o nome da camada.
				if (!this.search && lines.length === 1 && all.every(({grp}) => !grp)) {
					const rest = all.filter(({type}) => type !== LINE);
					const kind = byKind[this.stateOf(lines[0].objectid)] || byKind.none;
					kind.push({name: lines[0].name, nodes: [this.routeRow(lines[0], [...tools, rest.length > 0 && folded(`${open ? 'Esconder' : 'Ver'} ${plural(rest.length, 'ponto', 'pontos')} de ${lines[0].name}`)], !seen, true),
						open && rest.length > 0 && el('div', {class: 'bb-entry-more'}, rest.slice(0, 300).map((object) => this.plainItem(object)))].filter(Boolean)});
					continue;
				}

				const down = lines.filter((object) => rank(object) === 0).length, into = this.search ? nodes : folders[worst.get(layer) < 2 ? 0 : 1];
				into.push(el('div', {class: 'bb-folder' + (seen ? '' : ' bb-hidden')},
					el('button', {type: 'button', class: 'bb-folder-name', title: layer.name, 'aria-expanded': String(open), onclick: () => this.flip(key)}, icon(open ? 'close' : 'open'), el('b', {}, layer.name),
						el('small', {class: 'bb-muted'}, down ? `${down} de ${lines.length} fora` : String(all.length))), tools));
				if (!open) continue;
				const groups = new Map();
				for (const object of match) groups.set(object.grp, [...(groups.get(object.grp) || []), object]);
				const inside = [];
				for (const [name, objects] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
					const path = key + '/' + name, shown = this.search || !name || this.open.has(path);
					if (name) inside.push(el('div', {class: 'bb-group', title: name},
						button((shown ? '▾ ' : '▸ ') + lastFolder(name), () => this.flip(path), 'bb-name'),
						el('span', {class: 'bb-count'}, String(objects.length)),
						multi && button('todas', () => this.toggleMulti(objects.filter((o) => o.type === LINE).map((o) => o.objectid)), 'bb-more')
					));
					if (!shown) continue;
					const routes = objects.filter(({type}) => type === LINE).sort(byState);
					const sorted = [...routes, ...objects.filter(({type}) => type !== LINE)];
					inside.push(...sorted.slice(0, 300).map((object) => object.type === LINE ? this.routeRow(object, [], !seen) : this.plainItem(object)));
					if (sorted.length > 300) inside.push(el('div', {class: 'bb-note'}, `Mais ${sorted.length - 300}. Use a busca para achar.`));
				}
				into.push(el('div', {class: 'bb-folder-body'}, inside));
			}
			if (this.search) return nodes;
			const titles = {down: 'Caídas', high: STATES.high.label, ok: 'No ar', unknown: 'Sem dado', none: 'Sem porta vinculada'};
			const section = (kind) => {
				const rows = byKind[kind].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', {numeric: true}));
				if (!rows.length) return [];
				const shown = multi || !this.folded.has('state-' + kind);
				return [el('button', {type: 'button', class: 'bb-list-state', 'data-state': kind, disabled: multi, 'aria-expanded': String(shown), onclick: () => this.fold('state-' + kind)},
					icon(shown ? 'close' : 'open'), el('span', {}, titles[kind]), el('small', {}, String(rows.length))), ...(shown ? rows.flatMap((row) => row.nodes) : [])];
			};
			nodes.push(...section('down'), ...section('high'), ...folders[0], ...section('ok'), ...section('unknown'), ...section('none'), ...folders[1]);
			if (!nodes.length) return [el('div', {class: 'bb-note'}, edit ? 'Nenhuma rota ainda. Importe um KMZ ou desenhe a primeira rota.' : 'Nenhuma rota cadastrada ainda.')];
			const every = this.layers.every(({visible}) => visible == 1), hidden = this.layers.filter(({visible}) => visible != 1).length;
			// Na seleção de várias a lista fica sempre aberta.
			const open = multi || !this.folded.has('routes'), total = list.reduce((sum, {lines}) => sum + lines.length, 0);
			const head = el('button', {type: 'button', class: 'bb-folder-name', disabled: multi, title: open ? 'Recolher as rotas' : 'Abrir as rotas', 'aria-expanded': String(open), onclick: () => this.fold('routes')},
				icon(open ? 'close' : 'open'), el('b', {}, 'Rotas'), el('small', {class: 'bb-muted'}, total + (hidden ? ` · ${plural(hidden, 'camada escondida', 'camadas escondidas')}` : '')));
			return [el('div', {class: 'bb-folder'}, head, this.eye(every, 'todos os enlaces', () => {
				for (const layer of this.layers) layer.visible = every ? 0 : 1;
				this.drawAll();
				this.renderTree();
			})), ...(open ? nodes : [])];
		}

		/* Recolhe ou abre e guarda neste navegador. */
		fold(key) {
			this.folded.has(key) ? this.folded.delete(key) : this.folded.add(key);
			try { localStorage.setItem('bbmap.folded', JSON.stringify([...this.folded])); } catch (e) { /* sem armazenamento local */ }
			this.renderTree();
		}

		flip(key) {
			this.open.has(key) ? this.open.delete(key) : this.open.add(key);
			this.renderTree();
		}

		/* ----- interação ----- */

		/* Libera para outra ação, fechando o que estiver aberto. Se houver algo a perder, pergunta e segue com "retry". */
		guard(retry = null) {
			if (this.mode !== 'view') {
				if (!this.leave) {
					this.message('Aguarde terminar de gravar.');
					return false;
				}
				if (this.leave.dirty()) {
					this.message('Há algo que ainda não foi salvo.', true, retry && ['Descartar e trocar', () => {
						this.toast.remove();
						this.leave?.cancel();
						if (this.mode === 'view') { this.dismissFocus(false); retry(); }
					}]);
					return false;
				}
				this.leave.cancel();
			}
			this.dismissFocus(false);
			return true;
		}

		message(text, error = false, action = null) {
			clearTimeout(this.messageTimer);
			this.toast?.remove();
			this.toast = el('div', {class: 'bb-toast' + (error ? ' bb-error' : ''), role: 'alert'}, text, action && button(action[0], action[1]));
			this.root.append(this.toast);
			this.messageTimer = setTimeout(() => this.toast.remove(), error || action ? 8000 : 4000);
		}

		setBar(...content) {
			this.bar.replaceChildren(...content);
			this.bar.hidden = !content.length;
		}

		onObjectClick(id, zoom = false) {
			if (this.mode === 'multi') {
				if (this.objects.get(id).type === LINE) this.toggleMulti([id]);
				return;
			}
			if (this.mode !== 'view' && !(zoom && this.guard(() => this.onObjectClick(id, true)))) return;
			this.clickedObject = !zoom;
			this.select(id);
			// Depois de abrir o painel, para a rota caber na parte livre do mapa.
			if (zoom) this.fit([id], this.panelSide());
		}

		select(id) {
			const old = this.selected, lag = this.lag;
			this.selected = id;
			this.lag = null;
			if (lag || [old, id].some((one) => this.objects.get(one)?.type === SERVICE)) this.restyle();
			if (old) this.style(old);
			if (id) { this.style(id); this.showDetails(id); this.warmRack(this.objects.get(id)); }
			else this.panel.hidden = true;
			// Outra rota escolhida no meio do tour: as demais deixam de ficar apagadas.
			if (this.tour.id && this.tour.id !== id) { this.tour.id = null; this.restyle(); }
			this.renderTree();
		}

		onMapClick(e) {
			if (this.mode === 'draw') this.addDrawPoint(e.latlng);
			else if (this.mode === 'view' && !this.clickedObject && (this.selected || this.lag)) this.select(null);
			this.clickedObject = false;
		}

		onKey(e) {
			if (this.mode !== 'draw' || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
			if (e.key === 'Escape') this.cancelDraw();
			else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') this.finishDraw();
			else if (e.key === 'Backspace') { e.preventDefault(); this.undoDraw(); }
		}

		/* ----- desenhar ----- */

		startDraw(type) {
			if (!this.guard()) return;
			this.select(null);
			this.enter('draw', type === POINT ? 'pin' : 'route', () => this.cancelDraw(), () => this.draft.points.length > 0);
			this.draft = {type, points: [], line: L.polyline([], {color: '#b100cd', weight: 4, interactive: false}).addTo(this.map),
				guide: L.polyline([], {color: '#b100cd', weight: 2, dashArray: '4 6', interactive: false}).addTo(this.map)};
			this.canvas.classList.add('bb-cross');
			this.drawBar();
		}

		drawBar() {
			const {type, points} = this.draft;
			if (type === POINT) this.setBar('Clique no mapa onde fica o local.', button('Cancelar', () => this.cancelDraw()));
			else this.setBar(
				points.length ? `${plural(points.length, 'ponto', 'pontos')} · ${km(lengthOf([points]))}` : 'Clique no mapa para começar a rota.',
				...(points.length ? [button('Desfazer', () => this.undoDraw())] : []),
				...(points.length > 1 ? [button('Concluir', () => this.finishDraw(), '')] : []),
				button('Cancelar', () => this.cancelDraw())
			);
		}

		snap(latlng) {
			const at = this.map.latLngToContainerPoint(latlng);
			let best = 12, found = null;
			for (const [id, shape] of this.shapes) {
				if (this.objects.get(id).type !== POINT) continue;
				const distance = at.distanceTo(this.map.latLngToContainerPoint(shape.getLatLng()));
				if (distance < best) { best = distance; found = shape.getLatLng(); }
			}
			return found || latlng;
		}

		addDrawPoint(latlng) {
			const {type, points} = this.draft;
			const at = this.snap(latlng.wrap());
			const point = [at.lat, at.lng];
			if (type === POINT) {
				this.endDraw();
				this.objectForm({type: POINT, name: '', grp: '', descr: '', color: '#2774a4', width: 4, geom: point, links: []});
				return;
			}
			// O duplo clique que conclui a rota chega antes como dois cliques no mesmo lugar.
			const last = points[points.length - 1];
			if (last && this.map.latLngToContainerPoint(last).distanceTo(this.map.latLngToContainerPoint(point)) < 4) return;
			points.push(point);
			this.draft.line.setLatLngs(points);
			this.drawBar();
		}

		onMapMove(e) {
			if (this.mode === 'draw' && this.draft.points.length) {
				this.draft.guide.setLatLngs([this.draft.points[this.draft.points.length - 1], this.snap(e.latlng)]);
			}
		}

		undoDraw() {
			this.draft.points.pop();
			this.draft.line.setLatLngs(this.draft.points);
			this.draft.guide.setLatLngs([]);
			this.drawBar();
		}

		endDraw() {
			this.draft.line.remove();
			this.draft.guide.remove();
			this.draft = null;
			this.mode = 'view';
			this.canvas.classList.remove('bb-cross');
			this.setBar();
		}

		cancelDraw() { this.endDraw(); }

		finishDraw() {
			const {type, points} = this.draft;
			if (type !== LINE) return;
			if (points.length < 2) { this.message('A rota precisa de pelo menos 2 pontos.', true); return; }
			this.endDraw();
			this.objectForm({type: LINE, name: '', grp: '', descr: '', color: '#2774a4', width: 4, geom: [points], links: []});
		}

		/* ----- ajustar o traçado ----- */

		startGeometry(object) {
			this.geomEdit = {object, handles: L.layerGroup().addTo(this.map),
				line: object.type === POINT ? null : (object.type === LINE ? L.polyline(object.geom, {color: '#b100cd', weight: 4, interactive: false})
					: L.polygon(object.geom.map((ring) => [ring]), {color: '#b100cd', weight: 3, interactive: false})).addTo(this.map)};
			this.shapes.get(object.objectid)?.remove();
			this.syncAnimation();
			this.drawHandles();
		}

		stopGeometry() {
			this.geomEdit?.handles.remove();
			this.geomEdit?.line?.remove();
			this.geomEdit = null;
			this.setBar();
		}

		drawHandles() {
			const {object, handles, line} = this.geomEdit;
			const handle = (cls) => L.divIcon({className: 'bb-handle ' + cls, iconSize: [14, 14]});
			handles.clearLayers();

			if (object.type === POINT) {
				L.marker(object.geom, {icon: handle('bb-main'), draggable: true}).addTo(handles)
					.on('dragend', (e) => { const p = e.target.getLatLng(); object.geom = [p.lat, p.lng]; });
				this.setBar('Arraste a marca para mudar o lugar.');
				return;
			}
			const bounds = this.map.getBounds();
			const min = object.type === LINE ? 2 : 3;
			const redraw = () => {
				line.setLatLngs(object.type === LINE ? object.geom : object.geom.map((ring) => [ring]));
				if (this.lengthLabel) this.lengthLabel.textContent = km(lengthOf(object.geom));
			};
			const visible = [];
			object.geom.forEach((part, p) => part.forEach((point, i) => bounds.contains(point) && visible.push([p, i])));
			if (visible.length > MAX_HANDLES) {
				this.setBar(`Há ${visible.length.toLocaleString('pt-BR')} pontos nesta área. Aproxime o mapa para ajustar o traçado.`);
				return;
			}
			this.setBar('Arraste os pontos. Os círculos menores criam um ponto novo; o botão direito apaga.');
			for (const [p, i] of visible) {
				const part = object.geom[p];
				L.marker(part[i], {icon: handle('bb-main'), draggable: true, zIndexOffset: 100}).addTo(handles)
					.on('drag', (e) => { const at = e.target.getLatLng(); part[i] = [at.lat, at.lng]; redraw(); })
					.on('dragend', (e) => { const at = this.snap(e.target.getLatLng()); part[i] = [at.lat, at.lng]; redraw(); this.drawHandles(); })
					.on('contextmenu', () => {
						if (part.length > min) part.splice(i, 1);
						else if (object.geom.length > 1) object.geom.splice(p, 1);
						else { this.message(`Precisa ter pelo menos ${min} pontos.`, true); return; }
						redraw();
						this.drawHandles();
					});
				if (i + 1 < part.length) {
					let added = false;
					L.marker([(part[i][0] + part[i + 1][0]) / 2, (part[i][1] + part[i + 1][1]) / 2], {icon: handle('bb-mid'), draggable: true}).addTo(handles)
						.on('drag', (e) => {
							const at = e.target.getLatLng();
							if (!added) { part.splice(i + 1, 0, [at.lat, at.lng]); added = true; }
							part[i + 1] = [at.lat, at.lng];
							redraw();
						})
						.on('dragend', () => this.drawHandles());
				}
			}
		}

		/* ----- painel ----- */

		/* Painel amplo ou compacto, em cada navegador. Só muda os painéis com gráfico: nos outros sobraria espaço vazio. */
		setRoomy(on, save = true) {
			this.roomy = on;
			this.panel.classList.toggle('bb-roomy', on && this.panel.contains(this.roomyButton));
			this.roomyButton.replaceChildren(icon(on ? 'shrink' : 'widen'));
			this.roomyButton.title = on ? 'Painel compacto' : 'Painel amplo';
			this.roomyButton.setAttribute('aria-label', this.roomyButton.title);
			if (save) try { localStorage.setItem('bbmap.roomy', on ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
		}

		/* Quanto do lado direito do mapa o painel cobre. */
		panelSide() {
			return this.map.getSize().x > 720 && !this.panel.hidden ? this.panel.offsetWidth + 30 : 40;
		}

		showPanel(title, content, onclose, extra = null) {
			const sized = extra !== null && content.some((node) => node.classList?.contains('bb-traffic'));
			this.panel.classList.toggle('bb-detail', extra !== null);
			this.panel.classList.remove('bb-settings', 'bb-wide', 'bb-edit', 'bb-edit-route', 'bb-folded');
			this.panel.replaceChildren(
				el('div', {class: 'bb-head'}, el('h4', {}, title), extra, sized ? this.roomyButton : null, el('button', {type: 'button', class: 'bb-x', title: 'Fechar', onclick: onclose}, '×')), ...content
			);
			this.setRoomy(this.roomy, false);
			this.panel.hidden = false;
		}

		showDetails(id) {
			const object = this.objects.get(id);
			if (!object) { this.select(null); return; }
			if (object.type === SERVICE) { this.showService(object); return; }
			// O painel é refeito a cada atualização: mantém a rolagem e o foco de quem está usando o gráfico.
			const again = this.detailed === id && !this.panel.hidden, scroll = again ? this.panel.scrollTop : 0;
			const focus = again && this.panel.contains(document.activeElement) ? document.activeElement : null;
			const status = this.status[id], state = STATES[status?.state];
			const content = [];
			// Descrição curta fica na linha dos dados; a longa ganha o próprio parágrafo.
			const descr = (object.descr || '').trim(), short = descr.length <= 60 && !descr.includes('\n');
			const ends = object.links.flatMap((link, index) => {
				const same = link.a && link.b && link.a.hostid !== undefined && link.a.hostid === link.b.hostid && link.a.port === link.b.port;
				return ['a', 'b'].filter((side) => link[side] && !(same && side === 'b'))
					.map((side) => ({key: `${index}${side}`, index, side, end: link[side], now: status?.links?.[index]?.[side]}));
			});
			// Com os dois lados, a distância aparece no desenho do enlace.
			const paired = ends.some(({side, index}) => side === 'a' && ends.some((one) => one.side === 'b' && one.index === index));
			const facts = [object.type === LINE && !paired && ['Traçado', km(object.length_m)], object.type === LINE && object.info?.fiber_m && ['Fibra', km(object.info.fiber_m)],
				object.type === POINT && ['Tipo', PLACES[this.kindOf(object)]], object.grp && ['Pasta', object.grp], descr && short && ['Descrição', descr]].filter(Boolean);
			if (facts.length) content.push(el('p', {class: 'bb-muted bb-facts'}, facts.map(([name, value]) => el('span', {}, name + ' ', el('b', {}, value)))));
			if (descr && !short) content.push(el('p', {class: 'bb-descr'}, descr));

			for (const group of this.groupsOf(id)) {
				content.push(el('div', {class: 'bb-card bb-lag-of'}, this.lagLine(group), button('Ver enlace', () => this.selectLag(group.groupid), 'btn-link')));
			}
			if (object.info?.fault) content.push(this.faultCard(object));
			const flows = ends.filter(({now}) => ['in', 'out', 'rx', 'tx'].some((role) => now?.itemids?.[role]));
			if (flows.length) content.push(this.trafficBlock(id, flows));
			if (object.type === LINE && ends.length) content.push(this.uptimeBlock(id));
			// O mesmo alerta pode vir das duas pontas: aparece uma vez só, do mais grave para o menos grave.
			const alerts = [...new Map(ends.flatMap(({now}) => now?.problems || []).map((one) => [one.name, one])).values()].sort((a, b) => b.severity - a.severity);
			if (alerts.length) content.push(el('div', {class: 'bb-route-alerts'}, el('div', {class: 'bb-tip-title'}, 'Alertas', el('span', {}, String(alerts.length))), this.alertLines(alerts)));
			const wrong = this.wrongWires(object);
			if (wrong.length) content.push(this.wrongCard(wrong));
			// Cada par de portas na sua linha: lado A à esquerda e lado B à direita.
			for (const index of new Set(ends.map((end) => end.index))) {
				const pair = ends.filter((end) => end.index === index);
				content.push(pair.length > 1 ? this.linkCard(object, pair) : el('div', {class: 'bb-ends'}, pair.map(({end, now, side}) => this.endCard(end, now, side, this.expected(object, index, side)))));
			}
			for (const host of object.type === POINT ? this.hostStates(object) : []) {
				content.push(el('div', {class: 'bb-card'}, host.host_name ? this.hostLink(host.hostid, host.host_name) : el('b', {}, 'Host sem acesso'), this.alertLines(host.problems),
					host.host_name && el('div', {class: 'bb-links'}, el('a', {href: 'zabbix.php?action=latest.view&hostids[]=' + host.hostid + '&filter_set=1', target: '_blank'}, 'Dados recentes'))));
			}
			if (object.type === LINE && !object.links.length) content.push(el('p', {class: 'bb-muted'}, 'Nenhuma porta vinculada. A cor é a do desenho.'));
			const racked = object.type === POINT && this.hostsOf(object).some(({host_name}) => host_name);
			if (this.config.can_edit || object.type === LINE || racked) {
				content.push(el('div', {class: 'bb-actions'}, racked && button('Abrir rack', () => this.openRack(this.objects.get(id)), ''), this.config.can_edit && button('Editar', () => this.objectForm(clone(object)), ''),
					object.type === LINE && button('Rompimento', () => this.faultForm(id)),
					object.type === LINE && button('Potência', () => this.opticForm(id)),
					this.config.can_edit && this.confirmButton('Apagar', 'Apagar mesmo?', async () => {
						await this.edit('delete_objects', {objectids: [id]});
						this.select(null);
						await this.load();
					})));
			}
			this.detailed = id;
			this.showPanel(object.name, content, () => this.select(null),
				state ? el('span', {class: 'bb-chip', style: `--chip: ${state.color}`}, state.label) : '');
			this.panel.scrollTop = scroll;
			if (focus?.isConnected) focus.focus({preventScroll: true});
		}

		/* ----- serviços (L2VC, VPLS, L3VPN, transporte) ----- */

		get services() {
			return [...this.objects.values()].filter(({type}) => type === SERVICE)
				.sort((a, b) => (a.info.code || a.name).localeCompare(b.info.code || b.name, 'pt-BR', {numeric: true}));
		}

		visible(object) {
			if (object.type !== SERVICE) return this.layerVisible(object.layerid);
			const {on, off} = this.shown;
			return on && !off.has(kindOf(object)) && !off.has(object.objectid);
		}

		/* Liga e desliga serviços: tudo, um tipo ou um só. Vale neste navegador. */
		showServices(change) {
			change(this.shown);
			try { localStorage.setItem('bbmap.services', JSON.stringify({on: this.shown.on, off: [...this.shown.off]})); } catch (e) { /* sem armazenamento local */ }
			const chosen = this.objects.get(this.selected);
			if (chosen?.type === SERVICE && !this.visible(chosen)) this.select(null);
			this.drawAll();
			this.renderTree();
		}

		setTraffic(on, save = true) {
			this.trafficOn = on;
			this.setToggle(this.trafficToggle, on, `Tráfego escrito no mapa: ${on ? 'ligado' : 'desligado'} (só neste navegador)`);
			if (save) try { localStorage.setItem('bbmap.traffic', on ? '1' : '0'); } catch (e) { /* sem armazenamento local */ }
			this.drawLabels();
		}

		arcsOf(object) {
			const {objectid, geom} = object;
			if (BbService.isMesh(object)) return BbService.star(this.map, [geom[0][0], ...geom.map(([, at]) => at)]).arcs;
			return geom.map(([a, b], i) => BbService.arc(this.map, a, b, ...(this.fan.get(`${objectid}/${i}`) || [])));
		}

		/* Estado de cada arco e do serviço todo. Num L3VPN, um local fora não é o serviço fora. */
		serviceNow(object) {
			const links = this.status[object.objectid]?.links || [], linked = object.links.some((link) => link.a || link.b);
			const mesh = BbService.isMesh(object), hub = links[0]?.a?.state === 'down';
			// Sem principal, cada local cai sozinho. Com menos de dois no ar não sobra com quem falar.
			const down = mesh ? [hub, ...object.geom.map((arc, i) => links[i]?.b?.state === 'down')] : object.geom.map((arc, i) => hub || links[i]?.b?.state === 'down'), count = down.filter(Boolean).length;
			if (!linked) return {down, linked, label: '', color: object.color};
			if (count && count < down.length - (mesh ? 1 : 0)) return {down, linked, label: `${count} de ${down.length} fora`, color: '#e8710a'};
			const state = count ? 'down' : this.stateOf(object.objectid) || 'unknown';
			return {down, linked, label: state === 'down' ? 'Fora do ar' : STATES[state].label, color: STATES[state].color};
		}

		styleService(id) {
			const object = this.objects.get(id), {down} = this.serviceNow(object), {dash} = BbService.KINDS[kindOf(object)];
			const active = id === this.selected, faded = this.dimmed(id) || !active && this.objects.get(this.selected)?.type === SERVICE;
			this.shapes.get(id).getLayers().forEach((line, i) => {
				const inside = !active && this.bundled.has(`${id}/${i}`);
				line.options.interactive = !inside;
				line.setStyle({color: down[i] ? STATES.down.color : object.color, weight: active ? 5 : 3, opacity: inside ? 0 : faded ? 0.18 : 0.95, dashArray: dash});
			});
			if (active) { this.shapes.get(id).bringToFront(); this.liftPoints(); }
		}

		/* Os pontos ficam sempre por cima: uma rota trazida para a frente cobria o host e ficava com o clique dele. */
		liftPoints() {
			if (this.lifting) return;
			this.lifting = true;
			queueMicrotask(() => {
				this.lifting = false;
				for (const [id, shape] of this.shapes) if (this.objects.get(id)?.type === POINT && shape._map) shape.bringToFront();
			});
		}

		/* Etiquetas no mapa: o número de cada serviço e, com o tráfego ligado, os valores dos serviços e das rotas. */
		drawLabels() {
			if (!this.labels) return;
			this.labels.clearLayers();
			const taken = [], chosen = this.objects.get(this.selected)?.type === SERVICE ? this.selected : null;
			const add = (id, spots, text, flow, color, cls, arc, group) => {
				const at = BbService.place(this.map, spots, (text.length + flow.length) * 6.6 + (text && flow ? 26 : 20), taken);
				if (!at) return;
				const mark = L.marker(at, {keyboard: false, icon: L.divIcon({className: 'bb-label', iconSize: [0, 0], html: el('div', {class: cls + (text ? '' : ' bb-label-flow'), style: `--label: ${color}`}, text, flow && el('b', {}, flow))}), riseOnHover: true});
				mark.on('click', () => {
					if (!group) { this.onObjectClick(id); return; }
					mark.closeTooltip();
					this.onBundleClick(group, at, false);
					this.clickedObject = false; // o clique na etiqueta não chega ao mapa
				});
				mark.bindTooltip(new CardTip({className: 'bb-card-tip', opacity: 1, direction: 'right', offset: [12, 0]}).setContent(() => group ? this.bundleTip(group) : this.tooltip(id, arc)));
				this.labels.addLayer(mark);
			};
			const shown = [...this.shapes.keys()].map((id) => this.objects.get(id)).filter((object) => object && !this.dimmed(object.objectid));
			if (!chosen) for (const group of this.bundles) {
				const now = this.bundleNow(group);
				// Lugares quase juntos: a etiqueta cobriria a linha. Com algo fora, aparece mesmo assim.
				if (group.ids.every((id) => this.dimmed(id)) || group.size < 50 && !now.down) continue;
				add(null, group.spots, now.label, '', now.color, 'bb-label-service', undefined, group);
			}
			for (const object of shown.filter(({type, objectid}) => type === SERVICE && (!chosen || objectid === chosen))) {
				const {down} = this.serviceNow(object), links = this.status[object.objectid]?.links || [];
				const spots = this.labelSpots.get(object.objectid);
				if (spots.center) {
					const now = this.serviceNow(object);
					add(object.objectid, spots.center, (object.info.code || object.name).slice(0, 24), '', now.down.some(Boolean) ? now.color : object.color, 'bb-label-service');
					if (this.trafficOn) spots.forEach((list, i) => {
						const flow = BbService.flow(i ? links[i - 1]?.b : links[0]?.a);
						if (flow) add(object.objectid, list, '', flow, down[i] ? STATES.down.color : object.color, 'bb-label-service', i);
					});
					continue;
				}
				spots.forEach((spots, i) => {
					if (!chosen && this.bundled.has(`${object.objectid}/${i}`)) return;
					const flow = this.trafficOn ? (links.length === 1 && BbService.flow(links[0].a)) || BbService.flow(links[i]?.b) : '';
					add(object.objectid, spots, (object.info.code || object.name).slice(0, 24), flow, down[i] ? STATES.down.color : object.color, 'bb-label-service', i);
				});
			}
			if (!this.trafficOn) return;
			for (const {type, objectid, links} of shown) {
				if (type !== LINE) continue;
				const now = this.status[objectid]?.links || [];
				const ends = links.flatMap((link, i) => ['a', 'b'].map((side) => ({end: link[side], now: now[i]?.[side]})));
				const best = ends.find(({now}) => BbService.flow(now));
				if (!best) continue;
				if (!this.labelSpots.has(objectid)) this.labelSpots.set(objectid, BbService.spots(this.objects.get(objectid).geom));
				add(objectid, this.labelSpots.get(objectid), best.end.keep === undefined ? portName(best.end, best.now).slice(0, 22) : '', BbService.flow(best.now), STATES[this.stateOf(objectid)].color, 'bb-label-route');
			}
		}

		siteName({info, links}, i) {
			const end = i ? links[i - 1]?.b : links[0]?.a;
			return end?.host_name || info.sites?.[i] || (end ? 'Host sem acesso' : `Local ${i + 1}`);
		}

		serviceTree() {
			const all = this.services, edit = this.config.can_edit;
			if (!all.length && this.search) return [];
			const text = (object) => [object.name, object.info.code, BbService.KINDS[kindOf(object)].label, ...object.geom.map((arc, i) => this.siteName(object, i + 1)), this.siteName(object, 0)].join(' ').toLowerCase();
			const match = this.search ? all.filter((object) => text(object).includes(this.search)) : all;
			if (this.search && !match.length) return [];
			const {on, off} = this.shown, turn = (seen, ...keys) => () => this.showServices((shown) => {
				// keys: do mais específico para o mais geral. Para mostrar, liga também o que estiver por cima.
				if (seen) shown.off.add(keys[0]);
				else { shown.on = true; for (const key of keys) shown.off.delete(key); }
			});
			const nodes = this.search ? [] : [this.listTools(!all.length ? '' : on ? 'No mapa' : 'Escondidos do mapa', edit && ['Novo serviço', () => this.serviceForm()],
				all.length > 0 && this.eye(on, 'todos os serviços', () => this.showServices((shown) => { shown.on = !shown.on; })))];
			if (!all.length) return [...nodes, el('div', {class: 'bb-note'}, 'Nenhum serviço ainda. Cadastre L2VC, VPLS, L3VPN ou transporte para ver os arcos no mapa.')];
			for (const [kind, {label, color}] of Object.entries(BbService.KINDS)) {
				const list = match.filter((object) => kindOf(object) === kind);
				if (!list.length) continue;
				const open = !!this.search || !this.folded.has(kind), seen = on && !off.has(kind);
				nodes.push(el('div', {class: 'bb-folder' + (seen ? '' : ' bb-hidden')},
					el('button', {type: 'button', class: 'bb-folder-name', 'aria-expanded': String(open), onclick: () => this.fold(kind)}, icon(open ? 'close' : 'open'), el('i', {class: 'bb-kind', style: 'background:' + color}), el('b', {}, label), el('small', {class: 'bb-muted'}, String(list.length))),
					this.eye(seen, label, turn(seen, kind))));
				if (!open) continue;
				nodes.push(...list.slice(0, 300).map((object) => {
					const id = object.objectid, now = this.serviceNow(object), places = object.geom.length + 1;
					const sites = Array.from({length: places}, (_, i) => this.siteName(object, i));
					return this.row({name: object.name, title: `${object.name}\n${sites.join('\n')}`, color: now.linked ? now.color : object.color, label: now.label, bad: now.linked && now.label !== STATES.ok.label,
						badge: object.info.code && el('i', {class: 'bb-code', style: '--kind: ' + color}, object.info.code), info: places > 2 ? `${places} locais` : sites.join(' ↔ '),
						on: id === this.selected, faded: !seen || off.has(id), onclick: () => this.openService(id), side: [this.eye(seen && !off.has(id), object.name, turn(seen && !off.has(id), id, kind))]});
				}));
				if (list.length > 300) nodes.push(el('div', {class: 'bb-note'}, `Mais ${list.length - 300}. Use a busca para achar.`));
			}
			return nodes;
		}

		/* Pela lista: um serviço desligado é ligado para aparecer. */
		openService(id) {
			const go = () => {
				const object = this.objects.get(id);
				if (!this.visible(object)) this.showServices(({off}) => { this.shown.on = true; off.delete(kindOf(object)); off.delete(id); });
				this.onObjectClick(id, true);
			};
			if (this.mode === 'view' || this.guard(go)) go();
		}

		serviceTip(object) {
			const now = this.serviceNow(object), links = this.status[object.objectid]?.links || [], {label} = BbService.KINDS[kindOf(object)];
			const many = object.geom.length > 1 || !now.linked;
			return el('div', {class: 'bb-tip' + (now.linked ? ' bb-tip-route' : '')},
				el('div', {class: 'bb-tip-top', style: `--chip: ${now.color}`},
					el('div', {class: 'bb-tip-head'}, el('strong', {}, object.name), now.linked && el('span', {class: 'bb-chip'}, now.label)),
					el('div', {class: 'bb-muted'}, [label, object.info.code, object.geom.length > 1 && `${object.geom.length + 1} locais`].filter(Boolean).join(' · '))),
				many ? this.tipSites(object, 8) : this.tipLink(object.links[0], links[0]),
				!many && [0, 1].filter((i) => !(i ? object.links[0].b : object.links[0].a)).map((i) => el('div', {class: 'bb-tip-part bb-muted'}, `${this.siteName(object, i)}: sem porta vinculada`)));
		}

		/* Uma curva de um serviço com vários locais: só o destino dela. Quando todos falam entre si, a curva é de um local. */
		arcTip(object, i) {
			const links = this.status[object.objectid]?.links || [], mesh = BbService.isMesh(object), site = mesh ? i : i + 1;
			const own = site ? object.links[site - 1]?.b : object.links[0]?.a, now = site ? links[site - 1]?.b : links[0]?.a;
			const hub = mesh ? null : object.links[0]?.a, link = {...(hub && {a: hub}), ...(own && {b: own})}, status = {a: hub ? links[0]?.a : undefined, b: now};
			const states = [hub && (status.a?.state || 'unknown'), own && (now?.state || 'unknown')].filter(Boolean);
			const state = STATES[['down', 'high', 'unknown', 'ok'].find((name) => states.includes(name)) || (states.length ? 'unknown' : '')];
			const name = this.siteName(object, site), bare = [...(mesh ? [] : [[hub, 0]]), [own, site]].filter(([end]) => !end);
			return el('div', {class: 'bb-tip bb-tip-route'},
				el('div', {class: 'bb-tip-top', style: `--chip: ${state?.color || object.color}`},
					el('div', {class: 'bb-tip-head'}, el('strong', {}, mesh ? name : `${this.siteName(object, 0)} ↔ ${name}`), state && el('span', {class: 'bb-chip'}, state.label)),
					el('div', {class: 'bb-muted'}, [BbService.KINDS[kindOf(object)].label, object.info.code].filter(Boolean).join(' · '))),
				// Só a porta do destino vale: a do principal soma todos.
				states.length > 0 && this.tipLink(link, status, ['b']),
				bare.map(([, at]) => el('div', {class: 'bb-tip-part bb-muted'}, `${this.siteName(object, at)}: sem porta vinculada`)),
				el('div', {class: 'bb-tip-part bb-muted bb-tip-from'}, (mesh ? 'Total deste local com todos os outros. ' : '') + `Serviço ${object.name}, com ${object.geom.length + 1} locais. Clique para ver todos.`));
		}

		/* Serviço com vários locais: o principal em cima, como na rota, e o tráfego separado por destino.
		   Quando todos falam entre si não há principal, e a porta só sabe o total do local, não com quem ele falou. */
		tipSites(object, limit) {
			const links = this.status[object.objectid]?.links || [], count = object.geom.length + 1, mesh = BbService.isMesh(object);
			const sites = Array.from({length: count}, (none, i) => ({name: this.siteName(object, i), link: i ? object.links[i - 1]?.b : object.links[0]?.a, now: i ? links[i - 1]?.b : links[0]?.a}));
			const flows = ({now}) => !!now && now.state !== 'down' && now.state !== 'unknown' && !!(now.in || now.out);
			const row = ({name, link, now}, hub) => el('div', {class: 'bb-tip-end'},
				el('i', {style: 'background:' + (link ? (STATES[now?.state] || STATES.unknown).color : 'var(--bb-line)')}),
				el('b', {}, name),
				link?.port && el('div', {class: 'bb-muted'}, portName(link, now)),
				!link ? el('div', {class: 'bb-muted'}, 'Sem porta vinculada')
					: now?.state === 'down' ? el('div', {class: 'bb-tip-out'}, 'Fora do ar')
					: !flows({now}) ? el('div', {class: 'bb-muted'}, 'Sem dado de tráfego')
					: !hub && el('div', {class: 'bb-tip-site-flow'}, el('span', {class: 'bb-flow-in', title: 'Download'}, '↓ ' + (now.in || '–')), el('span', {class: 'bb-flow-out', title: 'Upload'}, '↑ ' + (now.out || '–'))));
			const [first, ...rest] = sites, top = !mesh && flows(first), list = mesh ? sites : rest, some = list.some(flows);
			const rail = (nodes) => el('div', {class: 'bb-tip-ends', style: '--rail:' + object.color}, nodes);
			return [
				!mesh && el('div', {class: 'bb-tip-part'}, top && this.flowTiles(first.now), top && first.now.util !== undefined && this.useBar(first.now), rail([row(first, true)])),
				el('div', {class: 'bb-tip-part'},
					el('div', {class: 'bb-muted'}, mesh ? 'Tráfego de cada local' : some ? 'Tráfego por destino' : 'Destinos'),
					rail(list.slice(0, limit).map((site) => row(site))),
					list.length > limit && el('div', {class: 'bb-muted bb-tip-from'}, `Mais ${list.length - limit}. Clique para ver.`),
					some && el('div', {class: 'bb-muted bb-tip-from'}, mesh ? 'Total de cada local com todos os outros, visto da porta dele' : 'Visto da porta de cada destino'))
			];
		}

		showService(object) {
			const id = object.objectid, again = this.detailed === id && !this.panel.hidden, scroll = again ? this.panel.scrollTop : 0;
			const focus = again && this.panel.contains(document.activeElement) ? document.activeElement : null;
			const now = this.serviceNow(object), links = this.status[id]?.links || [];
			const ends = object.links.flatMap((link, i) => ['a', 'b'].filter((side) => link[side]).map((side) => ({key: `${i}${side}`, side, end: link[side], now: links[i]?.[side]})));
			const flows = ends.filter(({now}) => ['in', 'out', 'rx', 'tx'].some((role) => now?.itemids?.[role]));
			const bare = Array.from({length: object.geom.length + 1}, (none, i) => i).filter((i) => !(i ? object.links[i - 1]?.b : object.links[0]?.a));
			this.detailed = id;
			this.showPanel(object.name, [
				el('p', {class: 'bb-muted bb-facts'}, [BbService.KINDS[kindOf(object)].label, object.info.code, object.geom.length > 1 && `${object.geom.length + 1} locais`].filter(Boolean).join(' · ')),
				object.descr && el('p', {class: 'bb-descr'}, object.descr),
				flows.length > 0 && this.trafficBlock(id, flows),
				ends.length > 0 && el('div', {class: 'bb-ends'}, ends.map(({end, now}) => this.endCard(end, now))),
				bare.length > 0 && el('p', {class: 'bb-muted'}, `Sem porta vinculada: ${BbLag.list(bare.map((i) => this.siteName(object, i)))}.`),
				this.config.can_edit && el('div', {class: 'bb-actions'}, button('Editar', () => this.serviceForm(clone(object)), ''),
					this.confirmButton('Apagar', 'Apagar mesmo?', async () => {
						await this.edit('delete_objects', {objectids: [id]});
						this.select(null);
						await this.load();
					}))
			].filter(Boolean), () => this.select(null), now.linked ? el('span', {class: 'bb-chip', style: `--chip: ${now.color}`}, now.label) : '');
			this.panel.scrollTop = scroll;
			if (focus?.isConnected) focus.focus({preventScroll: true});
		}

		/* Onde o host fica: no ponto dele, na ponta de uma rota ligada a ele ou no inventário do Zabbix. */
		hostPlace(hostid, inventory) {
			const ends = [];
			for (const object of this.objects.values()) {
				const {type, geom, name, links} = object;
				if (type === POINT && this.hostsOf(object).some((host) => host.hostid === hostid)) return {at: geom, from: `no local ${name}`};
				if (type !== LINE) continue;
				const side = ['a', 'b'].find((s) => links.some((link) => link[s]?.hostid === hostid));
				if (side) ends.push({name, tips: [geom[0][0], geom[geom.length - 1].slice(-1)[0]], side});
			}
			// A ponta que se repete em outra rota do mesmo host é a certa. Com uma rota só, vale o lado do vínculo.
			for (const one of ends) for (const tip of one.tips) {
				if (ends.some((two) => two !== one && two.tips.some((other) => L.latLng(tip).distanceTo(other) < 1500))) return {at: tip, from: `na ponta da rota ${one.name}`};
			}
			if (ends.length) return {at: ends[0].tips[ends[0].side === 'a' ? 0 : 1], from: `em uma ponta da rota ${ends[0].name}. Confira se é a certa`};
			return inventory ? {at: inventory, from: 'pelo inventário do Zabbix'} : null;
		}

		serviceForm(object = {type: SERVICE, layerid: '0', name: '', grp: '', descr: '', color: BbService.KINDS.l2vc.color, width: 3, geom: [], links: [], info: {kind: 'l2vc', code: '', sites: [], mesh: true}}) {
			this.select(null);
			this.dismissFocus(false);
			const KINDS = BbService.KINDS;
			let kind = kindOf(object), color = object.color, mesh = !!object.info.mesh || !KINDS[kindOf(object)].multi;
			const count = Math.max(2, object.geom.length + 1);
			const sites = Array.from({length: count}, (none, i) => ({at: (i ? object.geom[i - 1]?.[1] : object.geom[0]?.[0]) || null, name: object.info.sites?.[i] || '', link: {a: i ? object.links[i - 1]?.b : object.links[0]?.a}}));
			const used = () => KINDS[kind].multi ? sites : sites.slice(0, 2);
			const name = el('input', {type: 'text', value: object.name, maxLength: 255, placeholder: 'Ex.: Cliente, Sede x POP Norte'});
			const code = el('input', {type: 'text', value: object.info.code || '', maxLength: 60});
			const descr = el('textarea', {value: object.descr, rows: 2, maxLength: 4000});
			const vlans = el('div', {class: 'bb-results bb-vlans'}), codeField = el('div', {class: 'bb-code-field'}, this.field('', code), vlans), colorBox = el('div'), list = el('div'), folds = this.foldList(list), meshBox = el('div', {class: 'bb-mesh'}, this.field('Como os locais se falam', BbUi.choices({label: 'Como os locais se falam', kind: 'segments', value: mesh ? 'mesh' : 'hub', options: {mesh: 'Todos entre si', hub: 'Só com o principal'}, onchange: (value) => { mesh = value === 'mesh'; draw(); }}))), more = button('+ Outro local', () => { sites.push({at: null, name: '', link: {}}); draw(); }, 'btn-link');
			this.shapes.get(object.objectid)?.remove();
			const layer = L.layerGroup().addTo(this.map);

			/* VC ID e VLAN andam juntos: a porta escolhida sugere o número, e o número escolhido marca a porta nas pontas. */
			const guess = {value: '', site: null};
			const fromPort = (site, port) => {
				const vlan = KINDS[kind].vlan && port ? BbService.vlanOf(port) : null, mine = guess.site === site && code.value === guess.value;
				if (!vlan || code.value.trim() && !mine) return;
				const before = guess.value;
				Object.assign(guess, {value: vlan, site});
				code.value = vlan;
				// A outra ponta acompanha se estava na VLAN de antes.
				for (const other of used()) if (other !== site) matchPort(other, !!before && portVlan(other) === before);
			};
			const portVlan = ({picker, link: {a: end}}) => BbService.vlanOf(picker?.ports?.find(({port}) => port === end?.port) || {});
			const matchPort = (site, force = false) => {
				const {picker, link: {a: end}} = site, vlan = code.value.trim();
				if (!KINDS[kind].vlan || !vlan || !picker?.ports || !end) return;
				// Porta física escolhida à mão continua como está.
				if (end.keys && !(force && portVlan(site) !== null)) return;
				const port = picker.ports.find((one) => BbService.vlanOf(one) === vlan);
				if (port && port.port !== end.port) picker.choose(port);
			};
			const showVlans = () => {
				if (!KINDS[kind].vlan) { vlans.replaceChildren(); return; }
				const found = new Map(), hosts = used().filter(({picker}) => picker?.ports);
				for (const site of hosts) for (const port of site.picker.ports) {
					const vlan = BbService.vlanOf(port);
					if (!vlan) continue;
					const row = found.get(vlan) || {vlan, sites: new Set(), note: ''};
					row.sites.add(site);
					row.note ||= portLabel(port.label).match(/\(([\s\S]+)\)$/)?.[1].trim() || '';
					found.set(vlan, row);
				}
				const typed = code.value.trim() === guess.value ? '' : code.value.trim().toLowerCase();
				const rows = [...found.values()].filter(({vlan, note}) => (vlan + ' ' + note.toLowerCase()).includes(typed)).sort((a, b) => b.sites.size - a.sites.size || a.vlan - b.vlan);
				vlans.replaceChildren(...rows.slice(0, 100).map(({vlan, sites, note}) => button(el('span', {}, el('b', {}, vlan), el('span', {class: 'bb-muted'},
					[sites.size > 1 ? kind === 'l2vc' ? 'nas duas pontas' : `em ${sites.size} locais` : 'só em ' + [...sites][0].link.a.host_name, note].filter(Boolean).join(' · '))), () => {
					code.value = vlan;
					Object.assign(guess, {value: vlan, site: null});
					vlans.replaceChildren();
					for (const site of used()) matchPort(site, true);
				}, 'bb-result')));
				if (!rows.length && !typed) vlans.append(el('div', {class: 'bb-note'}, hosts.length ? 'Nenhuma VLAN monitorada nestes hosts.' : 'Escolha os hosts abaixo para ver as VLANs deles.'));
			};
			code.addEventListener('focus', showVlans);
			code.addEventListener('input', showVlans);
			code.addEventListener('keydown', (e) => { if (e.key === 'Escape') vlans.replaceChildren(); });
			codeField.addEventListener('focusout', (e) => { if (!codeField.contains(e.relatedTarget)) vlans.replaceChildren(); });

			const lines = () => {
				layer.arcs?.forEach((line) => line.remove());
				const [hub, ...rest] = used(), placed = used().filter(({at}) => at).map(({at}) => at);
				layer.arcs = KINDS[kind].multi && mesh && placed.length > 2 ? BbService.star(this.map, placed).arcs.map((arc) => L.polyline(arc, {color, weight: 4, dashArray: KINDS[kind].dash, interactive: false}).addTo(this.map)) : rest.filter(({at}) => at && hub.at).map(({at}) => L.polyline(BbService.arc(this.map, hub.at, at), {color, weight: 4, dashArray: KINDS[kind].dash, interactive: false}).addTo(this.map));
			};
			const label = (i) => KINDS[kind].multi ? (i || mesh ? `Local ${i + 1}` : 'Local principal') : `Ponta ${'AB'[i]}`;
			const markers = () => {
				layer.clearLayers();
				used().forEach((site, i) => {
					if (!site.at) return;
					const mark = L.marker(site.at, {draggable: true, title: `${label(i)}: arraste para mudar o lugar`, icon: L.divIcon({className: 'bb-label', iconSize: [0, 0], html: el('div', {class: 'bb-label-site', style: `--label: ${color}`}, KINDS[kind].multi ? String(i + 1) : 'AB'[i])})});
					mark.on('drag', () => { const {lat, lng} = mark.getLatLng(); site.at = [+lat.toFixed(6), +lng.toFixed(6)]; lines(); });
					mark.on('dragend', () => { site.from = 'onde você colocou'; site.note?.(); });
					layer.addLayer(mark);
				});
				lines();
			};
			/* Meio da parte do mapa que o formulário não cobre. */
			const center = () => {
				const size = this.map.getSize(), free = size.x - this.panel.offsetWidth - 20;
				const p = this.map.containerPointToLatLng([(free > 120 ? free : size.x) / 2, size.y / 2 - 20]);
				return [+p.lat.toFixed(6), +p.lng.toFixed(6)];
			};
			const draw = () => {
				codeField.querySelector('span').textContent = KINDS[kind].code;
				code.placeholder = KINDS[kind].hint;
				const palette = BbUi.palette({label: 'Cor no mapa', value: color, colors: {'#a855f7': 'Roxo', '#f08a24': 'Laranja', '#12a594': 'Turquesa', '#2774a4': 'Azul', '#ec4899': 'Rosa', '#64748b': 'Cinza'}, onchange: (value) => { color = value ?? palette.value; markers(); }});
				colorBox.replaceChildren(this.field('Cor no mapa', palette));
				meshBox.hidden = !KINDS[kind].multi || sites.length < 3;
				more.hidden = !KINDS[kind].multi || sites.length > 60;
				list.className = 'bb-service-sites' + (KINDS[kind].multi ? '' : ' bb-sides');
				list.replaceChildren(...used().map((site, i) => {
					const where = el('div', {class: 'bb-muted bb-hint'}), own = el('div');
					site.note = () => where.replaceChildren(site.at ? `No mapa ${site.from || 'no lugar gravado'}. Arraste o marcador para mudar.` : 'Ainda sem lugar no mapa. ',
						site.at ? '' : button('Colocar no mapa', () => { site.at = center(); site.from = 'no meio da tela'; site.note(); markers(); }, 'btn-link'));
					const change = () => {
						const end = site.link.a;
						if (end?.hostid && end.hostid !== site.host) {
							const found = this.hostPlace(end.hostid, end.place);
							site.at = found?.at || site.at || center();
							site.from = found?.from || 'no meio da tela, porque este host não tem lugar cadastrado';
							markers();
							const known = L.latLngBounds(used().filter(({at}) => at).map(({at}) => at));
							if (!this.map.getBounds().contains(known)) this.clearPanel({type: LINE, geom: [used().filter(({at}) => at).map(({at}) => at)]}, true);
						}
						site.host = end?.hostid;
						const input = el('input', {type: 'text', value: site.name, maxLength: 255, oninput: () => { site.name = input.value; }});
						own.replaceChildren(...(end ? [] : [this.field('Ou só o nome do local, sem porta', input)]));
						site.note();
					};
					site.host = site.link.a?.hostid;
					const picker = site.picker = this.endPicker(site.link, 'a', true, change, false, label(i));
					picker.onport = (port) => fromPort(site, port);
					picker.onports = () => matchPort(site);
					change();
					return folds.add(site, () => label(i), () => this.endText(site.link.a) || site.name.trim(), picker, own, where, KINDS[kind].multi && (i > 0 || mesh) && sites.length > 2 && button('Remover local', () => { sites.splice(i, 1); draw(); }, 'btn-link'));
				}));
				folds.sync();
				markers();
			};
			const values = () => JSON.stringify([kind, mesh, color, name.value, code.value, descr.value, used().map(({at, name, link}) => [at, name, link.a])]);
			const close = () => {
				layer.arcs?.forEach((line) => line.remove());
				layer.remove();
				this.mode = 'view';
				this.panel.hidden = true;
				this.panel.replaceChildren();
				this.drawAll();
			};
			const cancel = () => { close(); this.select(object.objectid || null); };
			let before;
			this.enter('form', null, cancel, () => values() !== before);
			const save = button('Salvar', async () => {
				const all = used(), stop = (text) => this.message(text, true);
				if (!name.value.trim()) { name.focus(); stop('Dê um nome.'); return; }
				for (const [i, {link: {a: end}, name: text, at}] of all.entries()) {
					if (end && end.keep === undefined && !end.keys) { stop(`Escolha a porta de ${end.host_name}, ou remova esse host.`); return; }
					if (!end && !text.trim()) { stop(`${label(i)}: escolha um host ou escreva o nome do local.`); return; }
					if (!at) { stop(`${label(i)}: coloque no mapa.`); return; }
				}
				save.disabled = true;
				await this.saving(async () => {
					const [hub, ...rest] = all;
					const {objectids} = await this.edit('save_objects', {objects: [{...object, layerid: '0', name: name.value, descr: descr.value, color, geom: rest.map(({at}) => [hub.at, at]),
						links: rest.map(({link}, i) => ({...(!i && hub.link.a && {a: hub.link.a}), ...(link.a && {b: link.a})})),
						info: {kind, mesh: !!KINDS[kind].multi && mesh, code: code.value.trim(), sites: all.map(({link, name: text}) => link.a ? '' : text.trim())}}]});
					close();
					this.showServices((shown) => { shown.on = true; shown.off.delete(kind); shown.off.delete(objectids[0]); });
					this.folded.delete(kind);
					this.list = 'services';
					await this.load();
					this.select(objectids[0]);
					this.message('Salvo.');
				});
				save.disabled = false;
			}, '');
			const fold = button('Ver o mapa', () => {
				const folded = this.panel.classList.toggle('bb-folded');
				fold.textContent = folded ? 'Voltar ao formulário' : 'Ver o mapa';
				fold.setAttribute('aria-expanded', String(!folded));
			}, 'btn-link');
			fold.title = 'Recolhe o formulário para ajustar os lugares. O que você preencheu fica guardado.';
			fold.setAttribute('aria-expanded', 'true');
			this.showPanel(object.objectid ? 'Editar serviço' : 'Novo serviço', [
				el('div', {class: 'bb-form bb-service-form'},
					BbUi.choices({label: 'Tipo', kind: 'segments', value: kind, options: Object.fromEntries(Object.entries(KINDS).map(([key, {label}]) => [key, label])), onchange: (value) => {
						if (color === KINDS[kind].color) color = KINDS[value].color;
						kind = value;
						vlans.replaceChildren();
						draw();
					}}),
					el('div', {class: 'bb-pair'}, this.field('Nome', name), codeField),
					el('h5', {}, 'Locais e portas'),
					el('p', {class: 'bb-muted bb-hint'}, 'Vincule a porta de onde sai o tráfego do serviço: a Vlanif, a subinterface ou a porta do cliente.'),
					el('div', {class: 'bb-fold-all'}, folds.all), list, more, meshBox,
					el('div', {class: 'bb-pair'}, colorBox, this.field('Observações', descr))),
				el('div', {class: 'bb-actions'}, save, button('Cancelar', cancel))
			], cancel, fold);
			this.panel.classList.add('bb-edit', 'bb-edit-route');
			draw();
			before = values();
			const placed = used().filter(({at}) => at).map(({at}) => at);
			if (placed.length) this.clearPanel({type: LINE, geom: [placed]});
			if (!object.objectid) name.focus();
		}

		/* ----- enlaces protegidos (LAG) ----- */

		lagRoutes(id) { return this.groups.find(({groupid}) => groupid === id)?.paths.flat().map(({route}) => route) || []; }
		groupsOf(id) { return this.groups.filter(({groupid}) => this.lagRoutes(groupid).includes(id)); }
		lagState(group) { return BbLag.inspect(group, this.objects, this.status, this.lags[group.groupid]); }

		lagLine(group, cls = '') {
			const now = this.lagState(group);
			return el('div', {class: cls}, el('div', {class: 'bb-lag-line'}, el('span', {}, group.name), el('span', {class: 'bb-chip', style: `--chip: ${now.color}`}, now.label)),
				now.state !== 'ok' && el('div', {class: 'bb-muted'}, now.text));
		}

		lagTree() {
			const edit = this.config.can_edit && this.objects.size > 0;
			const match = this.groups.filter(({name}) => name.toLowerCase().includes(this.search));
			if (this.search && !match.length) return [];
			const nodes = this.search ? [] : [this.listTools('', edit && ['Novo enlace protegido', () => this.lagForm({name: '', lag: {}, paths: []})])];
			if (!this.groups.length) nodes.push(el('div', {class: 'bb-note'}, 'Nenhum enlace protegido ainda. Junte as rotas por onde uma entrega passa para saber se ela continua no ar quando uma cai.'));
			return [...nodes, ...match.map((group) => {
				const now = this.lagState(group), go = () => this.selectLag(group.groupid);
				return this.row({name: group.name, title: now.text, color: now.color, label: now.label, bad: now.state !== 'ok', info: now.state === 'ok' ? now.label : plural(group.paths.length, 'caminho', 'caminhos'),
					on: group.groupid === this.lag, onclick: () => { if (this.guard(go)) go(); }});
			})];
		}

		selectLag(id) {
			this.select(null);
			this.lag = id;
			this.restyle();
			this.showLag(id);
			this.renderTree();
			const routes = this.lagRoutes(id).filter((route) => this.shapes.has(route)), bounds = L.latLngBounds([]);
			for (const route of routes) bounds.extend(this.boundsOf(route));
			if (bounds.isValid()) this.map.fitBounds(bounds, {paddingTopLeft: [60, 40], paddingBottomRight: [this.panelSide(), 50], maxZoom: 15, animate: false});
		}

		/* Caminhos que passam pelo mesmo lugar: um rompimento só derruba os dois. */
		sharedNotes(paths) {
			const notes = [];
			paths.forEach((one, i) => paths.slice(i + 1).forEach((two, k) => {
				const names = `Os caminhos ${i + 1} e ${i + k + 2}`;
				let meters = 0;
				for (const a of one) for (const b of two) {
					if (a.route === b.route) { meters = Infinity; continue; }
					const [x, y] = [this.objects.get(a.route), this.objects.get(b.route)], key = `${a.route}/${b.route}`;
					if (!x || !y) continue;
					if (!this.sharedPaths.has(key)) this.sharedPaths.set(key, BbLag.shared(x.geom, y.geom));
					meters += this.sharedPaths.get(key);
				}
				if (meters === Infinity) notes.push(`${names} usam a mesma rota: um rompimento derruba os dois.`);
				else if (meters) notes.push(`${names} passam juntos por cerca de ${km(meters)}: um rompimento ali derruba os dois.`);
			}));
			return notes;
		}

		showLag(id) {
			const group = this.groups.find(({groupid}) => groupid === id);
			if (!group) { this.select(null); return; }
			const again = this.detailed === 'lag' + id && !this.panel.hidden, scroll = again ? this.panel.scrollTop : 0;
			const now = this.lagState(group), lag = this.lags[id] || {};
			const flows = ['a', 'b'].filter((side) => group.lag[side] && (lag[side]?.itemids?.in || lag[side]?.itemids?.out))
				.map((side) => ({key: side, end: group.lag[side], now: lag[side]}));
			const notes = [...now.notes, ...this.sharedNotes(group.paths)];
			this.detailed = 'lag' + id;
			this.showPanel(group.name, [
				el('p', {class: 'bb-lag-text'}, now.text),
				notes.length > 0 && el('ul', {class: 'bb-card bb-lag-notes'}, notes.map((note) => el('li', {}, note))),
				flows.length > 0 && this.trafficBlock('lag' + id, flows),
				now.traffic !== null && now.capacity ? el('div', {class: 'bb-card'}, el('b', {}, 'Capacidade no ar'),
					el('div', {class: 'bb-muted'}, `${BbLag.bps(now.traffic)} de ${BbLag.bps(now.capacity)}`),
					this.useBar({util: Math.round(now.traffic / now.capacity * 1000) / 10, speed: BbLag.bps(now.capacity)})) : null,
				el('div', {class: 'bb-ends'}, now.paths.map((path, i) => {
					const state = STATES[path.state];
					return el('div', {class: 'bb-card'},
						el('div', {class: 'bb-state'}, el('i', {style: 'background:' + state.color}), el('b', {}, 'Caminho ' + (i + 1)), el('span', {class: 'bb-muted'}, state.label)),
						path.members.map(({route, name, pair}) => {
							const ends = this.objects.get(route)?.links.filter((link, k) => pair === undefined || pair === k) || [];
							const links = this.status[route]?.links?.filter((link, k) => pair === undefined || pair === k) || [];
							return el('div', {class: 'bb-lag-route'}, button(name, () => this.objects.has(route) && this.onObjectClick(route, true), 'btn-link'),
								ends.flatMap((link, k) => ['a', 'b'].filter((side) => link[side]).map((side) =>
									el('div', {class: 'bb-muted'}, link[side].keep !== undefined ? 'Host sem acesso' : `${link[side].host_name} · ${portName(link[side], links[k]?.[side])}`))));
						}),
						path.traffic !== null && el('div', {class: 'bb-lag-load'}, `${BbLag.bps(path.traffic)}${path.capacity ? ' de ' + BbLag.bps(path.capacity) : ''}`));
				})),
				this.config.can_edit && el('div', {class: 'bb-actions'}, button('Editar', () => this.lagForm(clone(group)), ''),
					this.confirmButton('Apagar', 'Apagar mesmo?', async () => {
						await this.edit('delete_group', {groupid: id});
						this.select(null);
						await this.load();
						this.message('Enlace apagado. As rotas continuam no mapa.');
					}))
			].filter(Boolean), () => this.select(null), el('span', {class: 'bb-chip', style: `--chip: ${now.color}`}, now.label));
			this.panel.scrollTop = scroll;
		}

		lagForm(group) {
			this.select(null);
			const lines = [...this.objects.values()].filter(({type}) => type === LINE).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', {numeric: true}));
			const name = el('input', {type: 'text', value: group.name, maxLength: 255, placeholder: 'Ex.: Sede x POP Norte'});
			const paths = group.paths.length ? group.paths : [[{}], [{}]];
			const list = el('div'), folds = this.foldList(list), notes = el('ul', {class: 'bb-card bb-lag-notes', 'aria-live': 'polite'});
			const chosen = () => paths.map((path) => path.filter(({route}) => route)).filter((path) => path.length);
			const check = () => {
				const bare = [...new Set(chosen().flat().map(({route}) => route))].map((id) => this.objects.get(id)).filter((line) => line && !line.links.length);
				const all = [...bare.map((line) => `${line.name} não tem porta vinculada: vincule nela a porta física, senão não dá para saber se caiu.`), ...this.sharedNotes(chosen())];
				notes.replaceChildren(...all.map((note) => el('li', {}, note)));
				notes.hidden = !all.length;
			};
			const draw = () => {
				list.replaceChildren(...paths.map((path, i) => folds.add(path, () => 'Caminho ' + (i + 1), () => path.map(({route}) => this.objects.get(route)?.name).filter(Boolean).join(' + '),
					paths.length > 2 && button('Remover caminho', () => { paths.splice(i, 1); draw(); }, 'btn-link'),
					path.map((member, k) => {
						const route = el('select', {}, el('option', {value: ''}, 'Escolha a rota'), lines.map((line) => el('option', {value: line.objectid, selected: line.objectid === member.route}, line.name)));
						route.addEventListener('change', () => { path[k] = route.value ? {route: route.value} : {}; draw(); });
						const links = this.objects.get(member.route)?.links || [];
						const pair = links.length > 1 || member.pair === -1 ? el('select', {}, member.pair === -1 && el('option', {value: '-1', selected: true}, 'As portas escolhidas saíram da rota: escolha de novo'),
							el('option', {value: '', selected: member.pair === undefined}, 'Todas as portas da rota'),
							links.map((link, n) => el('option', {value: n, selected: member.pair === n}, ['a', 'b'].filter((side) => link[side]).map((side) => link[side].keep !== undefined ? 'Host sem acesso'
								: `${link[side].host_name} · ${portName(link[side], this.status[member.route]?.links?.[n]?.[side])}`).join('  ↔  ')))) : null;
						pair?.addEventListener('change', () => { if (pair.value === '') delete member.pair; else member.pair = +pair.value; check(); });
						return el('div', {class: 'bb-lag-member'}, BbUi.menu(route, {label: `Caminho ${i + 1}: rota`}), pair && BbUi.menu(pair, {label: `Caminho ${i + 1}: portas`}),
							path.length > 1 && button('Remover', () => { path.splice(k, 1); draw(); }, 'btn-link'));
					}),
					path.every(({route}) => route) && button('+ Outra rota neste caminho', () => { path.push({}); draw(); }, 'btn-link'))));
				folds.sync();
				check();
			};
			const change = () => { a.refresh(); b.refresh(); };
			const a = this.endPicker(group.lag, 'a', true, change, false), b = this.endPicker(group.lag, 'b', true, change, false);
			const values = () => JSON.stringify([name.value, group.lag, chosen()]);
			const before = values();
			const close = () => { this.mode = 'view'; this.panel.hidden = true; this.panel.replaceChildren(); };
			const cancel = () => { close(); if (group.groupid) this.selectLag(group.groupid); };
			this.enter('form', null, cancel, () => values() !== before);
			const save = button('Salvar', async () => {
				if (!name.value.trim()) { name.focus(); this.message('Dê um nome.', true); return; }
				const open = ['a', 'b'].map((side) => group.lag[side]).find((end) => end && end.keep === undefined && !end.keys);
				if (open) { this.message(`Escolha a porta de ${open.host_name}, ou remova esse host.`, true); return; }
				if (chosen().length < 2) { this.message('Escolha a rota de pelo menos dois caminhos.', true); return; }
				if (chosen().flat().some(({pair}) => pair === -1)) { this.message('Escolha de novo as portas do caminho marcado.', true); return; }
				save.disabled = true;
				await this.saving(async () => {
					const {groupid} = await this.edit('save_group', {...(group.groupid && {groupid: group.groupid}), name: name.value, lag: group.lag, paths: chosen()});
					close();
					await this.load();
					this.selectLag(groupid);
					this.message('Salvo.');
				});
				save.disabled = false;
			}, '');
			draw();
			this.showPanel(group.groupid ? 'Editar enlace protegido' : 'Novo enlace protegido', [
				el('div', {class: 'bb-form'},
					this.field('Nome da entrega', name),
					el('h5', {}, 'Caminhos'),
					el('p', {class: 'bb-muted bb-hint'}, 'Cada caminho é uma porta física do LAG. Se ele passa por mais de uma rota desenhada, acrescente todas.'),
					el('div', {class: 'bb-fold-all'}, folds.all), list, button('+ Outro caminho', () => { paths.push([{}]); draw(); }, 'btn-link'), notes,
					el('h5', {}, 'Porta do LAG (opcional)'),
					el('p', {class: 'bb-muted bb-hint'}, 'O Eth-Trunk ou Port-channel, de onde vem o tráfego total. Sem ela, o tráfego é a soma dos caminhos.'),
					el('div', {class: 'bb-card'}, el('div', {class: 'bb-sides'}, a, b))),
				el('div', {class: 'bb-actions'}, save, button('Cancelar', cancel))
			], cancel, '');
			this.panel.classList.add('bb-edit', 'bb-edit-route');
			if (!group.groupid) name.focus();
		}

		/* Disponibilidade da rota em 7, 30 e 90 dias, com a mesma conta do relatório de quedas. O painel é refeito a cada
		   atualização: a leitura fica guardada e só se repete depois de um tempo ou quando a rota cai ou volta. */
		uptimeBlock(id) {
			this.uptimes ??= new Map();
			const box = el('div', {class: 'bb-uptime'}), down = this.stateOf(id) === 'down';
			let saved = this.uptimes.get(id);
			if (!saved || saved.down !== down || Date.now() - saved.time > UPTIME_AGE) {
				saved = {down, time: Date.now(), data: saved?.data, open: saved?.open};
				this.uptimes.set(id, saved);
				saved.wait = this.request('bbmap.outages', {objectid: id, days: 90}).then((data) => { saved.data = data; saved.failed = false; }, () => { saved.failed = true; }).finally(() => { saved.wait = null; });
			}
			this.drawUptime(box, saved);
			saved.wait?.then(() => this.drawUptime(box, saved));
			return box;
		}

		drawUptime(box, saved) {
			const {data, failed} = saved, title = el('div', {class: 'bb-tip-title'}, 'Disponibilidade');
			if (!data || data.since === null) {
				box.replaceChildren(title, el('div', {class: 'bb-muted'}, data ? 'Sem histórico do estado do link.' : failed ? 'Não foi possível ler agora.' : 'Lendo…'));
				return;
			}
			const periods = [7, 30, 90].map((days) => uptime(data, days)), partial = periods.filter((one) => one.partial).map(({days}) => days);
			const list = [...data.outages].reverse();
			box.replaceChildren(title,
				el('div', {class: 'bb-uptime-periods'}, periods.map(({days, up, count, down}) => el('div', {}, el('span', {class: 'bb-muted'}, `${days} dias`), el('b', {}, percent(up)),
					el('small', {class: 'bb-muted'}, count ? plural(count, 'queda', 'quedas') : 'Sem quedas'), count > 0 && el('small', {class: 'bb-muted'}, span(down) + ' fora')))),
				partial.length ? el('div', {class: 'bb-muted bb-uptime-note'}, `Só há dados desde ${moment(data.since)}: ${partial.join(', ').replace(/, (\d+)$/, ' e $1')} dias contam a partir daí.`) : '',
				data.missing > 0 ? el('div', {class: 'bb-muted bb-uptime-note'}, `${plural(data.missing, 'porta', 'portas')} sem estado do link, fora da conta.`) : '',
				list.length ? el('details', {open: !!saved.open, ontoggle: (e) => { saved.open = e.target.open; }}, el('summary', {}, 'Ver quedas'),
					el('ol', {}, list.slice(0, 20).map(([start, end]) => el('li', {}, el('span', {}, moment(start)), el('b', {class: end ? '' : 'bb-tip-out'}, end ? span(end - start) : `há ${span(data.now - start)}, ainda fora`)))),
					list.length > 20 && el('div', {class: 'bb-muted'}, 'Mostrando as 20 últimas. O relatório de quedas traz mais.')) : '');
		}

		/* Tráfego da rota: uma porta por vez, com escolha quando há mais de uma. */
		trafficBlock(id, flows) {
			this.chart ??= new TrafficChart((params) => this.request('bbmap.history', params));
			if (this.flow?.id !== id) this.flow = {id, key: flows[0].key};
			const box = el('div', {class: 'bb-traffic'});
			const kinds = el('div');
			const draw = () => {
				const {now, end} = flows.find(({key}) => key === this.flow.key) || flows[0], ids = now.itemids;
				const traffic = ids.in || ids.out, light = ids.rx || ids.tx;
				const kind = light && (this.chartKind === 'light' || !traffic) ? 'light' : 'traffic';
				kinds.replaceChildren(...(traffic && light ? [BbUi.choices({label: 'O que mostrar no gráfico', kind: 'segments', value: kind,
					options: {traffic: 'Tráfego', light: 'Potência óptica'}, onchange: (value) => { this.chartKind = value; draw(); }})] : []));
				return kind === 'light' ? this.chart.show(kind, {in: ids.rx, out: ids.tx}, {in: now.rx, out: now.tx}, end.ref?.rx ?? null)
					: this.chart.show(kind, {in: ids.in, out: ids.out}, now);
			};
			if (flows.length > 1) {
				const select = el('select', {}, ...flows.map(({key, end, now}) =>
					el('option', {value: key, selected: key === this.flow.key}, `${end.host_name} · ${portName(end, now)}`)));
				select.addEventListener('change', () => { this.flow.key = select.value; draw(); });
				box.append(BbUi.menu(select, {label: 'Porta do gráfico'}));
			}
			box.append(kinds, draw());
			return box;
		}

		problems(list) {
			return list?.length ? el('ul', {class: 'bb-problems'}, list.map((p) => el('li', {}, p.name))) : null;
		}

		/* ----- equipamento em 3D ----- */

		hostLink(hostid, name) {
			return el('button', {type: 'button', class: 'bb-host-link bb-end-host', title: 'Ver o equipamento em 3D', onclick: () => this.openDevice(hostid, name)}, el('span', {}, name), icon('device'));
		}

		/* Linha do menu da engrenagem: ícone, nome e, se ajudar, o que ela faz. */
		gearOption(name, text, run, note = null) {
			return el('button', {type: 'button', class: 'bb-device-option', onclick: run}, icon(name), el('span', {}, el('span', {class: 'bb-option-name'}, text), note && el('small', {}, note)));
		}

		/* Menu que abre embaixo de um botão do topo. "onopen" monta o conteúdo na hora. */
		dropMenu(kind, opener, menu, onopen = null) {
			menu.hidden = true;
			opener.setAttribute('aria-expanded', 'false');
			const show = (on) => { menu.hidden = !on; opener.setAttribute('aria-expanded', String(on)); };
			opener.addEventListener('click', () => {
				if (menu.hidden) onopen?.();
				show(menu.hidden);
				if (!menu.hidden) menu.querySelector('input, button')?.focus({preventScroll: true});
			});
			// As setas andam pelas opções, como em qualquer menu.
			menu.addEventListener('keydown', (e) => {
				const all = [...menu.querySelectorAll('input, button')], step = {ArrowDown: 1, ArrowUp: -1}[e.key], at = all.indexOf(document.activeElement);
				if (!step || at < 0) return;
				e.preventDefault();
				all[(at + step + all.length) % all.length].focus();
			});
			const node = el('div', {class: kind}, opener, menu);
			node.close = () => { if (menu.hidden) return false; if (menu.contains(document.activeElement)) opener.focus({preventScroll: true}); show(false); return true; };
			node.addEventListener('focusout', (e) => { if (e.relatedTarget && !node.contains(e.relatedTarget)) show(false); });
			// O desenho em 3D não recebe foco: o clique fora também fecha.
			node.outside = (e) => { if (!node.contains(e.target)) show(false); };
			return node;
		}

		/* Engrenagem no topo da janela, com as configurações dentro. "menu" fica com hidden quando está fechado. */
		gearMenu(menu, label) {
			menu.classList.add('bb-device-menu');
			return this.dropMenu('bb-device-gear', el('button', {type: 'button', class: 'bb-gear-open', title: label, 'aria-label': label}, icon('settings'), el('span', {}, 'Opções'), icon('close')), menu);
		}

		/* Topo da janela, sempre numa linha: uma aba por rack e um menu com os equipamentos. "current": o host aberto, ou nada no rack. */
		hostsBar(place, current = null, rackid = null) {
			const dot = (state) => el('i', {style: 'background:' + STATES[state].color}), says = (state) => state === 'ok' ? 'Sem alertas' : STATES[state].label;
			const worst = (states) => ['down', 'high', 'ok'].find((state) => states.includes(state)) || 'unknown';
			const tabs = el('div', {class: 'bb-device-hosts', role: 'group', 'aria-label': 'Racks do local'});
			const go = (key, open) => { open(); this.root.querySelector(`.bb-device-nav [data-host="${key}"]`)?.focus({preventScroll: true}); };
			let all = [], shown = [], racks = [], here = '', now = place;

			const moreList = el('div', {class: 'bb-nav-menu'}), moreOpen = el('button', {type: 'button', class: 'bb-nav-open'});
			const more = this.dropMenu('bb-nav-drop', moreOpen, moreList, () => moreList.replaceChildren(...all.filter(({node}) => node.hidden).map(({key, name, state, empty, open}) =>
				el('button', {type: 'button', class: 'bb-nav-item', onclick: () => go(key, open)}, icon(state ? 'rack' : 'row'), el('span', {}, el('span', {class: 'bb-option-name'}, name), state && el('small', {}, empty ? 'Sem equipamentos' : says(state))), state && !empty && dot(state)))));

			const find = el('input', {type: 'text', placeholder: 'Buscar equipamento', 'aria-label': 'Buscar equipamento', oninput: () => drawList(), onkeydown: (e) => { if (e.key !== 'Enter') return; e.preventDefault(); rows.querySelector('button')?.click(); }});
			const search = el('div', {class: 'bb-search'}, icon('search'), find), rows = el('div', {class: 'bb-nav-rows'});
			const pickOpen = el('button', {type: 'button', class: 'bb-nav-open', 'data-host': current ?? 'hosts', 'aria-pressed': String(current !== null)});
			const pick = this.dropMenu('bb-nav-drop bb-nav-hosts', pickOpen, el('div', {class: 'bb-nav-menu'}, search, rows), () => { find.value = ''; drawList(); });
			const drawList = () => {
				const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), wanted = plain(find.value.trim()), held = rows.contains(document.activeElement) && document.activeElement.dataset.one;
				const rank = ({state}) => ['down', 'high', 'ok', 'unknown'].indexOf(state);
				const nodes = shown.filter(({host_name}) => plain(host_name).includes(wanted))
					.sort((a, b) => rank(a) - rank(b) || b.problems.length - a.problems.length || (b.u || 0) - (a.u || 0) || a.host_name.localeCompare(b.host_name, 'pt-BR', {numeric: true}))
					.map((one) => {
						const on = String(one.hostid) === String(current), alerts = one.problems.length;
						const where = [here === 'row' && racks.length > 1 && racks.find(({id}) => id === this.rackOf(now, one.r)).name, one.u ? 'U ' + one.u : one.u === 0 && 'Fora do rack', alerts ? plural(alerts, 'alerta', 'alertas') : says(one.state)].filter(Boolean);
						return el('button', {type: 'button', class: 'bb-nav-item', 'data-one': one.hostid, ...on && {'aria-current': 'true'}, onclick: () => on ? pick.close() : go(one.hostid, () => this.openDevice(one.hostid, one.host_name))},
							dot(one.state), el('span', {}, el('span', {class: 'bb-option-name'}, one.host_name), el('small', {}, where.join(' · '))));
					});
				rows.replaceChildren(...nodes.length ? nodes : [el('div', {class: 'bb-muted bb-nav-none'}, 'Nenhum equipamento encontrado.')]);
				if (held) rows.querySelector(`[data-one="${held}"]`)?.focus({preventScroll: true});
			};

			const bar = el('div', {class: 'bb-device-nav'}, tabs, more, pick);
			const drops = [more, pick];
			for (const drop of drops) {
				// Esc fecha só o menu, não a janela.
				drop.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drop.close()) e.stopPropagation(); });
				// Perto da borda direita, o menu anda para a esquerda até caber.
				drop.firstChild.addEventListener('click', () => {
					const menu = drop.lastChild, area = this.root.getBoundingClientRect();
					menu.style.left = '0px';
					if (!menu.hidden) menu.style.left = Math.min(0, area.right - 8 - menu.getBoundingClientRect().right) + 'px';
				});
			}
			const outside = (e) => { if (!bar.isConnected) document.removeEventListener('pointerdown', outside, true); else for (const drop of drops) drop.outside(e); };
			document.addEventListener('pointerdown', outside, true);

			/* As abas que não cabem vão para o "Mais". A do rack aberto fica sempre à vista. */
			const fit = () => {
				if (!bar.clientWidth) return;
				for (const {node} of all) node.hidden = false;
				more.hidden = true;
				const width = (node) => node.getBoundingClientRect().width, style = getComputedStyle(bar);
				let room = bar.clientWidth - parseFloat(style.paddingLeft) - (pick.hidden ? 0 : width(pick)), used = all.reduce((sum, {node}) => sum + width(node), 0);
				if (used > room) {
					more.hidden = false;
					moreOpen.replaceChildren(el('span', {}, 'Mais'), dot('unknown'), icon('close'));
					room -= width(more);
					for (const {node, pinned} of [...all].reverse()) if (used > room && !pinned) { used -= width(node); node.hidden = true; }
					const states = all.filter(({node, state, empty}) => node.hidden && state && !empty).map(({state}) => state);
					moreOpen.replaceChildren(el('span', {}, 'Mais'), states.length ? dot(worst(states)) : '', icon('close'));
				}
				if (more.hidden) more.close();
			};
			bar.refresh = () => {
				const focus = tabs.contains(document.activeElement) && document.activeElement.dataset.host;
				now = this.objects.get(place.objectid) || place;
				racks = this.racksOf(now);
				const hosts = this.hostStates(now).filter(({host_name}) => host_name);
				here = rackid === 'row' ? rackid : this.rackOf(now, current === null ? rackid : hosts.find(({hostid}) => String(hostid) === String(current))?.r);
				// Num rack, só os equipamentos dele; na fileira, os do local inteiro.
				shown = here === 'row' ? hosts : hosts.filter(({r}) => this.rackOf(now, r) === here);
				all = racks.length < 2 ? [{key: 'rack', name: now.info?.frame?.name || 'Rack', on: current === null, pinned: true, title: 'Ver os equipamentos juntos, no rack', open: () => this.openRack(now)}]
					: [{key: 'row', name: 'Todos os racks', on: here === 'row', pinned: here === 'row', title: 'Ver todos os racks deste local', open: () => this.openRow(now)}, ...racks.map(({id, name}) => {
						const state = this.rackState(now, id), empty = !hosts.some(({r}) => this.rackOf(now, r) === id);
						return {key: 'rack:' + id, name, on: current === null && id === here, pinned: id === here, state, empty, title: `${name}: ${empty ? 'sem equipamentos' : says(state).toLowerCase()}`, open: () => this.openRack(now, id)};
					})];
				for (const one of all) one.node = el('button', {type: 'button', 'data-host': one.key, 'aria-pressed': String(one.on), class: one.pinned ? 'bb-nav-here' : '', title: one.title, onclick: () => { if (!one.on) go(one.key, one.open); }},
					icon(one.key === 'row' ? 'row' : 'rack'), el('span', {}, one.name), one.state && !one.empty && dot(one.state));
				tabs.replaceChildren(...all.map(({node}) => node));
				const name = current !== null && shown.find(({hostid}) => String(hostid) === String(current))?.host_name;
				pick.hidden = !shown.length;
				pickOpen.title = name ? `${name}: trocar de equipamento` : 'Ver a lista de equipamentos';
				pickOpen.replaceChildren(...shown.length ? [dot(name ? shown.find(({host_name}) => host_name === name).state : worst(shown.map(({state}) => state))), el('span', {}, name || 'Equipamentos'), name ? '' : el('b', {}, String(shown.length)), icon('close')] : []);
				search.hidden = shown.length <= 8;
				if (pickOpen.getAttribute('aria-expanded') === 'true') drawList();
				bar.hidden = !shown.length && racks.length < 2;
				fit();
				if (focus) tabs.querySelector(`[data-host="${focus}"]`)?.focus({preventScroll: true});
			};
			bar.refresh();
			new ResizeObserver(fit).observe(bar);
			return bar;
		}

		/* Fundo escuro, teclado e fechamento das janelas do equipamento e do rack. */
		deviceWindow(node, onclose, onescape) {
			const before = document.activeElement;
			const back = el('div', {class: 'bb-device-back'}, node);
			// O que se faz aqui dentro não pode chegar aos atalhos do mapa.
			back.addEventListener('keydown', (e) => {
				if (e.key === 'Escape' && !this.root.querySelector('.bb-menu-pop')) { e.stopPropagation(); if (!onescape?.()) close(); }
				if (e.key !== 'Tab') return;
				const all = [...node.querySelectorAll('button, a, select, input')].filter((one) => !one.disabled && one.offsetParent), last = all[all.length - 1];
				if (e.shiftKey && (e.target === all[0] || e.target === node)) { e.preventDefault(); last?.focus(); }
				else if (!e.shiftKey && e.target === last) { e.preventDefault(); all[0].focus(); }
			});
			const close = this.closeDevice = () => {
				this.closeDevice = null;
				onclose();
				back.remove();
				if (before?.isConnected) before.focus({preventScroll: true});
			};
			return {back, close};
		}

		/* Lê o que o Zabbix informou de um equipamento: a situação de cada peça do desenho. "get" devolve {data, model, unit} de agora. */
		deviceReader(hostid, get) {
			const {isPort} = BbDevice, shape = () => BbDevice.fit(get().model, get().data);
			const ports = () => {
				const {data, unit} = get(), model = shape(), found = new Map(), drawn = new Set(BbDevice.slots(model).map(({id}) => id));
				for (const port of data.ports) {
					const at = BbDevice.portOf(port, model);
					if (at && at.unit === unit && drawn.has(at.id)) found.set(at.id, port);
				}
				return found;
			};
			const units = () => [...new Set(get().data.ports.map((port) => BbDevice.portOf(port, shape())).filter(Boolean).map((at) => at.unit))].sort((a, b) => a - b);
			// Rotas e serviços ligados a esta porta.
			const uses = (port) => [...this.objects.values()].filter(({links}) => links?.some((link) => ['a', 'b'].some((one) => String(link[one]?.hostid) === String(hostid)
				&& link[one].keys && Object.values(link[one].keys).length && (link[one].port === port.port || portName(link[one]) === portName(port, port)))));
			const count = (kind) => BbDevice.slots(shape()).filter(({type}) => type === kind).length;
			// Placa de um slot: o servidor já diz de que slot é cada item.
			const itemsOf = (slot) => slot.at !== undefined ? {items: get().data.parts.filter((part) => part.slot === slot.at), shared: []} : BbDevice.partItems(get().data.parts, slot.type, slot.n, count(slot.type));

			const states = () => {
				const all = new Map(), found = ports();
				for (const slot of BbDevice.slots(shape())) {
					if (!isPort(slot.type)) {
						const {items} = itemsOf(slot);
						// Entrada de reserva sem energia tem dado: o LED dela fica apagado, não cinza.
						all.set(slot.id, BbDevice.partHealth(slot, items) || (slot.spare && items.length ? null : 'unknown'));
						continue;
					}
					const port = found.get(slot.id);
					// Porta sem link só fica vermelha se fizer falta: tem alerta ou é de uma rota.
					all.set(slot.id, !port || port.state === 'unknown' ? null : port.state !== 'down' ? port.problems.length ? 'high' : port.state : port.problems.length || uses(port).length ? 'down' : null);
				}
				return all;
			};
			// Uso das portas que têm tráfego agora, para os LEDs. Sem a velocidade não há uso: conta como pouco.
			const traffic = () => new Map([...ports()].filter(([, port]) => [port.in, port.out].some((rate) => /[1-9]/.test(rate ?? ''))).map(([id, {util}]) => [id, util ?? 1]));
			const titleOf = (slot, port) => port ? portName(port, port) : slot.title ? slot.title : isPort(slot.type) ? BbDevice.PORTS[slot.type].name + (BbDevice.PORTS[slot.type].plain ? slot.n : `${get().unit ?? 0}/${BbDevice.PORTS[slot.type].card ?? 0}/${slot.n}`) : `${BbDevice.PARTS[slot.type]} ${slot.n}`;
			// Descrição da porta, que vem entre parênteses no nome do item.
			const note = (port) => portLabel(port.label || '').match(/\(([\s\S]+)\)$/)?.[1].trim() || '';
			const old = (age) => age > 3600 && age !== null ? ` (há ${age < 172800 ? Math.round(age / 3600) + ' h' : Math.round(age / 86400) + ' dias'})` : '';
			return {shape, ports, units, uses, count, itemsOf, states, traffic, titleOf, note, old};
		}

		/* Resumo do rack, no espaço ao lado do desenho: totais, tráfego somado, sensores do local, equipamentos e alertas.
		   "facts" é o que o Zabbix informou de cada host; "space" diz os U ocupados; "zoom" aproxima de um host. */
		rackOverview(place, list, facts, {space, zoom, title = 'Tráfego total do rack', rows = null}) {
			const now = () => this.objects.get(place.objectid) || place, edit = this.config.can_edit && this.mode === 'view';
			const HOUR = 3600000, sums = el('p', {class: 'bb-over-facts'}), chart = el('section', {class: 'bb-over-flow bb-flow'}), ambient = el('section'), table = el('section');
			const node = el('aside', {class: 'bb-rack-part bb-rack-over', hidden: true, 'aria-label': 'Resumo do rack'}, chart, ambient, table);
			let sensors = null, failed = false, editing = false, past = null, asked = 0;
			const curves = new Map(); // temperatura das últimas 24 horas de cada sensor
			const list_ = (key, ids) => Object.fromEntries(ids.map((id, i) => [`${key}[${i}]`, id]));
			// Tráfego somado das portas físicas de um equipamento.
			const flowOf = (data) => {
				const ports = (data?.ports || []).filter(({physical}) => physical), sum = (role) => {
					const all = ports.map(({bps}) => bps?.[role]).filter(Number.isFinite);
					return all.length ? all.reduce((a, b) => a + b, 0) : null;
				};
				return {in: sum('in'), out: sum('out'), ports: ports.length, up: ports.filter(({state}) => state === 'ok' || state === 'high').length};
			};
			const total = () => {
				const all = list.map(({hostid}) => flowOf(facts.get(hostid))), sum = (key) => all.map((one) => one[key]).filter(Number.isFinite).reduce((a, b) => (a ?? 0) + b, null);
				return {in: sum('in'), out: sum('out'), ports: sum('ports'), up: sum('up')};
			};
			const plot = new TrafficChart(async () => {
				if (!past || Date.now() - asked > 300000) {
					past = (await this.request('bbmap.rack', list_('traffic', list.map(({hostid}) => hostid)))).traffic;
					asked = Date.now();
				}
				// A hora em andamento ainda não tem média: a linha termina no valor de agora.
				const to = Math.floor(Date.now() / 1000), rate = total(), end = (role) => past[role].length && rate[role] !== null ? [...past[role], [Math.max(to, past.to), rate[role], rate[role], rate[role]]] : past[role];
				return {from: past.from, to: Math.max(to, past.to), in: end('in'), out: end('out')};
			}, {height: 196, ranges: false, rich: true});
			plot.hours = 24;
			chart.append(el('div', {class: 'bb-over-top'}, el('h5', {title: 'Soma das portas físicas. O tráfego entre dois equipamentos daqui conta nos dois.'}, title), sums), plot.top, plot.body);

			const card = (title, ...more) => el('div', {class: 'bb-over-top'}, el('h5', {}, title), ...more);
			// Um alerta em uma linha: a bolinha tem a cor da gravidade.
			const curveOf = (itemid) => {
				const saved = curves.get(itemid);
				if (saved && Date.now() - saved.time < HOUR / 6) return saved.data;
				curves.set(itemid, {time: Date.now(), data: saved?.data});
				this.request('bbmap.history', {in: itemid, hours: 24}).then((data) => { curves.set(itemid, {time: Date.now(), data}); drawAmbient(); }, () => {});
				return saved?.data;
			};
			const KIND = {temp: 'Temperatura', humid: 'Umidade', mains: 'Energia', volt: 'Tensão', charge: 'Carga', time: 'Autonomia'};
			const drawAmbient = () => {
				if (editing) return;
				const hosts = now().env || [], found = sensors || [], named = new Set(found.map(({hostid}) => hostid)).size > 1;
				ambient.hidden = !hosts.length && !edit;
				const read = (one) => {
					const [, value, unit] = /^(-?[\d.,]+) (\S+)$/.exec(one.value) || [null, one.value, ''];
					const text = el('strong', {}, value, unit && el('small', {}, ' ' + unit)), name = one.name.replace(/_/g, ' '), about = [named && one.host_name, one.old && 'dado antigo'].filter(Boolean).join(' · ');
					if (one.kind !== 'temp') return el('div', {class: 'bb-over-read' + (one.bad ? ' bb-over-bad' : ''), title: one.host_name}, el('span', {class: 'bb-muted'}, name), text, about && el('small', {class: 'bb-muted'}, about));
					const curve = !one.old && curveOf(one.itemid), points = curve?.in || [], line = BbSpark.node();
					if (points.length > 1) BbSpark.draw(line, points, curve.from, curve.to, true);
					const edge = (pick, at) => Math.round(pick(...points.map((p) => p[at]))) + '°';
					return el('div', {class: 'bb-over-read bb-over-temp' + (one.bad ? ' bb-over-bad' : ''), title: one.host_name}, el('span', {class: 'bb-muted'}, name), text,
						el('small', {class: 'bb-muted'}, [points.length > 1 && `24 h: ${edge(Math.min, 3)} a ${edge(Math.max, 2)}`, about].filter(Boolean).join(' · ') || '\u00a0'), line);
				};
				const pick = edit && button(hosts.length ? 'Trocar sensores' : 'Escolher sensores', editSensors, 'btn-link');
				ambient.replaceChildren(card('Ambiente e energia', hosts.length > 0 && pick), ...found.length ? [el('div', {class: 'bb-over-reads'}, [true, false].map((warm) => found.filter(({kind}) => (kind === 'temp') === warm)).filter((group) => group.length).map((group) => el('div', {}, group.map(read)))), ...warned.slice(0, 3).map(alertRow)]
					: [el('p', {class: 'bb-muted'}, !hosts.length ? 'Escolha o host que mede a temperatura e a energia deste local. Pode ser também um nobreak, um retificador ou uma bateria.' : failed ? 'Não foi possível ler os sensores agora.' : sensors ? 'Os hosts escolhidos não têm temperatura, umidade, tensão nem carga com dados.' : 'Carregando…'), !hosts.length && pick].filter(Boolean));
			};
			// Só vale para todos depois de salvar.
			const editSensors = () => {
				editing = true;
				ambient.hidden = false;
				const rows = (now().env || []).map((host) => ({a: {hostid: host.hostid, host_name: host.host_name || 'Host sem acesso'}})), box = el('div', {class: 'bb-over-hosts'});
				const end = () => { editing = false; draw(); };
				const drawRows = () => {
					if (!rows.length) rows.push({});
					box.replaceChildren(...rows.map((row) => this.endPicker(row, 'a', false, () => {
						if (row.a && rows.some((one) => one !== row && one.a?.hostid === row.a.hostid)) delete row.a;
						if (!row.a && rows.length > 1) rows.splice(rows.indexOf(row), 1);
						drawRows();
					}, false, 'Host do sensor')), ...rows.every(({a}) => a) && rows.length < 6 ? [button('+ Outro host', () => { rows.push({}); drawRows(); box.querySelector('.bb-end input')?.focus(); }, 'btn-link')] : []);
				};
				const save = button('Salvar', async () => {
					save.disabled = true;
					const env = rows.filter(({a}) => a).map(({a}) => ({hostid: String(a.hostid), host_name: a.host_name}));
					try {
						await this.edit('save_info', {objectid: place.objectid, info: {env: env.map(({hostid}) => hostid)}});
						const object = now();
						if (env.length) object.env = env; else delete object.env;
						sensors = null;
						end();
						this.message('Sensores salvos.');
						await read();
						draw();
					}
					catch (e) { save.disabled = false; this.message(e.message, true); }
				}, '');
				drawRows();
				ambient.replaceChildren(card('Sensores do local'), box, el('div', {class: 'bb-rack-save'}, save, button('Cancelar', end)));
				ambient.scrollIntoView({block: 'nearest'});
				ambient.querySelector('input')?.focus({preventScroll: true});
			};
			const read = async () => {
				const ids = (now().env || []).map(({hostid}) => hostid);
				if (!ids.length) { sensors = null; warned = []; return; }
				try {
					const data = await this.request('bbmap.rack', list_('sensors', ids));
					sensors = data.sensors;
					warned = data.alerts;
					failed = false;
				}
				catch (e) { sensors = null; failed = true; }
			};
			let warned = []; // alertas dos hosts dos sensores
			const alertsOf = (hostid) => [...facts.get(hostid)?.alerts || []].sort((a, b) => b.severity - a.severity || a.age - b.age);
			// Valor com uma barra fina embaixo, quando se sabe o quanto ele é do máximo.
			const draw = () => {
				const known = new Set(list.map(({hostid}) => String(hostid))), rate = total(), used = space(), count = list.reduce((sum, {hostid}) => sum + alertsOf(hostid).length, 0) + warned.filter(({hostid}) => !known.has(hostid)).length;
				const fact = (value, text) => el('span', {}, el('b', {}, value), ' ' + text);
				sums.replaceChildren(...[rate.ports && fact(`${rate.up} de ${rate.ports}`, 'portas com link'), used && fact(`${used.free} U`, `livres de ${used.size}`), facts.size > 0 && (count ? fact(String(count), count === 1 ? 'alerta' : 'alertas') : el('span', {}, 'Sem alertas'))].filter(Boolean));
				const flows = rate.in !== null || rate.out !== null;
				plot.top.hidden = plot.body.hidden = !flows;
				if (flows) {
					const text = (role) => rate[role] === null ? '–' : TrafficChart.bps(rate[role]);
					plot.show('traffic', {in: 1, out: 1}, {in: text('in'), out: text('out')});
				}
				drawAmbient();
				const held = table.contains(document.activeElement) && document.activeElement.dataset.host, states = this.hostStates(now());
				if (rows) table.replaceChildren(card('Racks'), ...rows({flowOf, alertsOf}));
				else table.replaceChildren(card('Equipamentos'), ...list.length ? [] : [el('p', {class: 'bb-muted'}, 'Este rack ainda está vazio. Traga um equipamento de outro rack em Organizar > Mudar de rack, ou escolha o rack dele em Editar local.')], ...list.map((host) => {
					const data = facts.get(host.hostid), flow = flowOf(data), vitals = data ? BbDevice.vitals(data.parts) : [], vital = (title) => vitals.find((one) => one.title === title), state = states.find(({hostid}) => hostid === host.hostid)?.state || 'unknown', open = alertsOf(host.hostid);
					const name = el('button', {type: 'button', title: 'Aproximar de ' + host.host_name}, el('i', {style: 'background:' + STATES[state].color}), el('span', {}, host.host_name));
					name.dataset.host = host.hostid;
					const charge = vital('Carga'), feed = data?.parts.some(({kind}) => kind === 'feed'), own = (read) => data.parts.find((part) => part.read === read && !part.twin)?.value;
					const rateOf = (role, arrow) => el('span', {class: 'bb-flow-' + role}, el('i', {}, arrow), flow[role] === null ? '–' : TrafficChart.bps(flow[role]));
					return el('div', {class: 'bb-over-row', onclick: () => zoom(host.hostid)}, name, data ? feed ? meter('Rede', vital('Rede')) : meter('Temperatura', vital('Temperatura')) : el('span', {class: 'bb-muted bb-over-none'}, 'O Zabbix não respondeu'), data && (feed ? ['Saída', 'Uso'] : charge ? ['Carga', 'Saúde'] : ['CPU', 'Memória']).map((title) => meter(title, vital(title))), data && el('span', {class: 'bb-over-rates'}, ...feed ? [el('span', {title: 'Corrente de saída'}, vital('Corrente')?.value || '–'), el('span', {class: 'bb-muted'}, own('cells') || own('watts') || '')] : charge ? [el('span', {}, own('state') || '–'), el('span', {class: 'bb-muted', title: 'Autonomia estimada'}, /\d/.test(own('left') || '') ? own('left') : own('out') || '–')] : [rateOf('in', '↓'), rateOf('out', '↑')]),
						open.length > 0 && el('div', {class: 'bb-over-alerts'}, open.slice(0, 2).map(alertRow), open.length > 2 && el('span', {class: 'bb-muted'}, `e mais ${open.length - 2}`)));
				}));
				if (held) table.querySelector(`[data-host="${CSS.escape(held)}"]`)?.focus({preventScroll: true});
			};
			return {node, read, draw, editSensors, get editing() { return editing; }, cancel: () => { editing = false; draw(); }};
		}

		/* Os equipamentos de um ponto juntos, no rack em 3D. Um clique abre o equipamento sozinho. */
		/* Modelo do desenho: o que a pessoa escolheu ou o que o Zabbix informa. */
		rackModel(facts, hostid) {
			const data = facts.get(hostid);
			return [data && BbDevice.guess(data), data?.model, this.devices[hostid]].find((name) => name in BbDevice.MODELS) || null;
		}

		rackReader(facts, {hostid, model, unit}) { return this.deviceReader(hostid, () => ({data: facts.get(hostid), model, unit})); }

		/* O que entra no desenho de um rack. Pilha: cada unidade é um equipamento. */
		rackItems(list, facts) {
			return list.flatMap((host) => {
				const model = this.rackModel(facts, host.hostid), units = model && facts.has(host.hostid) ? this.rackReader(facts, {hostid: host.hostid, model}).units() : [];
				return (units.length ? units : [0]).map((unit, i) => ({...host, key: `${host.hostid}:${unit}`, unit, model, kit: BbDevice.fit(model, facts.get(host.hostid)), name: units.length > 1 ? `${host.host_name} (unidade ${unit})` : host.host_name}));
			});
		}

		pieceItems(all) { return all.map((piece) => ({key: 'piece:' + piece.id, hostid: 'piece:' + piece.id, name: piece.name || BbDevice.PIECES[piece.type].name, u: piece.u, piece})); }

		/* Passa para o desenho a situação de agora: portas, LEDs, fontes e placas. */
		rackPaint(view, items, facts, stateNow) {
			for (const item of items) {
				if (item.piece) continue;
				const data = facts.get(item.hostid), color = STATES[stateNow(item.hostid).state].color;
				if (!data || !item.model) { view.show(item.key, {states: new Map(), color}); continue; }
				const kit = BbDevice.fit(item.model, data);
				if (kit.sign !== item.kit.sign) view.units.get(item.key).refit(kit);
				item.kit = kit;
				const {states, traffic, itemsOf} = this.rackReader(facts, item), supply = (slot) => data.supply?.[`${item.unit}:${slot.id}`] || BbDevice.supplyOf(itemsOf(slot).items);
				view.show(item.key, {states: states(), traffic: traffic(), color, dc: new Set(BbDevice.slots(item.kit).filter((slot) => slot.type === 'power' && supply(slot) === 'dc').map(({id}) => id))});
			}
		}

		/* Todos os racks de um local em fileira, com o resumo do local inteiro. Um clique leva ao rack. */
		openRow(place) {
			this.closeDevice?.();
			const now = () => this.objects.get(place.objectid) || place, racks = this.racksOf(place), list = this.hostsOf(place).filter(({host_name}) => host_name), facts = new Map();
			let view = null, closed = false, side = 'front', cells = [], leaving = false, done = 0, fresh = false;
			const box = el('div', {class: 'bb-device-view'}), state = el('div', {class: 'bb-device-state', role: 'status'}, 'Carregando os racks…'), names = el('div', {class: 'bb-rack-names bb-row-names'}), legend = el('div', {class: 'bb-device-legend bb-rack-legend'}), hint = el('div', {class: 'bb-device-hint', hidden: true});
			let saving = false, placing = false; // placing: arrastar move equipamentos, sem precisar do Ctrl
			const edit = this.config.can_edit && this.mode === 'view', tools = el('div', {}), gear = this.gearMenu(tools, 'Opções do local'), time = el('span', {class: 'bb-muted'}), hosts = this.hostsBar(place, null, 'row');
			const faces = BbUi.choices({kind: 'segments', label: 'Face', value: side, options: {front: 'Frente', back: 'Traseira'}, onchange: (value) => { side = value; view?.face(value); }});
			const mine = (id) => this.hostStates(now()).filter(({host_name, r}) => host_name && this.rackOf(now(), r) === id);
			const space = (id) => { const rack = view?.ready && view.rack(id); return rack ? {size: rack.frameNow.size, free: rack.frameNow.size - rack.inside().reduce((sum, block) => sum + block.size, 0)} : null; };
			const choose = (id) => {
				if (leaving) return;
				if (!view?.ready) { this.openRack(now(), id); return; }
				leaving = true;
				// O mesmo lugar que o resumo do rack vai ocupar, para a imagem não pular na troca.
				const wide = box.clientWidth, cover = innerWidth > 900 ? Math.min(wide * .56, 980) : 0;
				over.node.hidden = names.hidden = hint.hidden = true;
				view.fly(id, cover, (still) => { if (!closed) this.openRack(now(), id, null, still); });
			};
			const over = this.rackOverview(place, list, facts, {
				title: 'Tráfego total do local',
				space: () => { const all = racks.map(({id}) => space(id)).filter(Boolean); return all.length ? {size: all.reduce((sum, one) => sum + one.size, 0), free: all.reduce((sum, one) => sum + one.free, 0)} : null; },
				rows: ({flowOf, alertsOf}) => racks.map(({id, name}) => {
					const own = mine(id), flows = own.map(({hostid}) => flowOf(facts.get(hostid))), sum = (key) => flows.map((one) => one[key]).filter(Number.isFinite).reduce((a, b) => (a ?? 0) + b, null);
					const used = space(id), ports = sum('ports'), open = own.flatMap(({hostid, host_name}) => alertsOf(hostid).map((alert) => ({...alert, host_name}))).sort((a, b) => b.severity - a.severity || a.age - b.age);
					const node = el('button', {type: 'button', title: 'Abrir ' + name}, el('i', {style: 'background:' + STATES[this.rackState(now(), id)].color}), el('span', {}, name));
					node.dataset.host = 'rack:' + id;
					const rate = (role, arrow) => el('span', {class: 'bb-flow-' + role}, el('i', {}, arrow), sum(role) === null ? '–' : TrafficChart.bps(sum(role)));
					return el('div', {class: 'bb-over-row', onclick: () => choose(id)}, node, meter('Equipamentos', {value: String(own.length)}), meter('Livre', used && {value: `${used.free} U`, share: (used.size - used.free) / used.size * 100, level: 'ok'}),
						meter('Com link', ports ? {value: `${sum('up')} de ${ports}`, share: sum('up') / ports * 100, level: 'ok'} : null), el('span', {class: 'bb-over-rates'}, rate('in', '↓'), rate('out', '↑')),
						open.length > 0 && el('div', {class: 'bb-over-alerts'}, open.slice(0, 2).map((alert) => alertRow({...alert, name: `${alert.host_name}: ${alert.name}`})), open.length > 2 && el('span', {class: 'bb-muted'}, `e mais ${open.length - 2}`)));
				})
			});
			const change = () => { const object = this.objects.get(place.objectid); close(); if (object) this.objectForm(clone(object)); };
			tools.replaceChildren(...edit ? [el('h5', {}, 'Para todos'), racks.length < 8 && this.gearOption('rack', 'Adicionar rack', () => this.openRack(now(), '', {add: true}), 'Outro rack neste mesmo local'),
				this.gearOption('sensor', 'Sensores do local', () => { gear.close(); over.editSensors(); }, 'Temperatura e energia no resumo'), this.gearOption('edit', 'Editar local', change, 'Nome, lugar e equipamentos')].filter(Boolean) : []);
			gear.hidden = !edit;
			const node = el('div', {class: 'bb-device', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Racks de ' + place.name, tabindex: '-1'},
				el('div', {class: 'bb-device-top'}, el('div', {class: 'bb-device-name'}, el('strong', {title: place.name}, place.name), el('div', {class: 'bb-device-extra'}, el('span', {class: 'bb-muted'}, plural(list.length, 'equipamento', 'equipamentos')), time)), hosts, faces, gear,
					el('button', {type: 'button', class: 'bb-icon', title: 'Fechar', 'aria-label': 'Fechar', onclick: () => close()}, icon('stop'))),
				el('div', {class: 'bb-rack-main bb-row-main'}, el('div', {class: 'bb-device-stage'}, box, names, state, legend, hint), over.node));
			const {back, close} = this.deviceWindow(node, () => { closed = true; clearInterval(timer); view?.close(); }, () => {
				if (gear.close()) return true;
				if (view?.held) return true;
				if (placing) { place3d(false); return true; }
				if (over.editing) { over.cancel(); node.focus({preventScroll: true}); return true; }
				return false;
			});
			node.addEventListener('pointerdown', gear.outside);
			const read = async () => {
				const queue = [...list], work = async () => {
					for (let host; !closed && (host = queue.shift());) {
						try {
							const data = await this.readDevice(host.hostid);
							facts.set(host.hostid, data);
							this.keepFact(host.hostid, data);
							BbDevice.warm(this.config.device, [this.rackModel(facts, host.hostid)]);
						}
						catch (e) { facts.delete(host.hostid); }
						done++;
						if (!view && !closed) state.textContent = `Lendo os equipamentos… ${done} de ${list.length}`;
					}
				};
				await Promise.all([work(), work(), work(), work()]);
				fresh = true;
			};
			const stateNow = (hostid) => this.hostStates(now()).find((one) => one.hostid === hostid) || {state: 'unknown', problems: []};
			const drawLegend = () => {
				const held = legend.contains(document.activeElement), some = cells.some(({items}) => items.length);
				legend.replaceChildren(...placing ? [button('Concluir', () => place3d(false), ''), el('span', {}, 'Arraste um equipamento para outro rack ou outro U. Cada mudança já vale para todos.')]
					: [edit && some && button('Mover equipamentos', () => place3d(true), ''), el('span', {class: edit && some ? 'bb-device-tip' : ''}, 'Clique num rack para abrir. Arraste para girar.'), edit && some && el('span', {class: 'bb-device-tip'}, 'Ctrl + clique e arraste leva a outro rack.')].filter(Boolean));
				if (held) legend.querySelector('button')?.focus({preventScroll: true});
			};
			const place3d = (on) => {
				if (!view?.ready || leaving) return;
				if (over.editing) over.cancel();
				placing = view.moving = on;
				hint.hidden = true;
				drawLegend();
			};
			const nameOf = (hostid) => cells.flatMap(({items}) => items).filter((item) => item.hostid === hostid).map(({host_name, name}) => host_name || name)[0];
			const rackName = (id) => racks.find((rack) => rack.id === id).name;
			/* Um equipamento foi solto em outro lugar. Grava na hora e oferece desfazer. */
			const dropped = async (hostid, touched, from) => {
				const all = view.seats(), here = all.get(hostid), before = new Map(), seats = new Map();
				hint.hidden = true;
				// Quem estava em posição automática nesses racks passa a ter um U, para não sair do lugar.
				for (const [one, {id, u, at}] of all) if (touched.includes(id)) {
					before.set(one, one === hostid ? {id: touched[0], u} : {id, u});
					seats.set(one, {id, u: at});
				}
				const apply = async (next, old, text, action = null) => {
					if (saving) return;
					saving = true;
					if (!closed) view.settle(next, new Set(view.cells.filter(({id}) => touched.includes(id))));
					try {
						await this.saveSeats(place, next);
						this.message(text, false, action);
					}
					catch (e) { if (!closed) view.settle(old); this.message(e.message, true); }
					saving = false;
					if (closed || leaving) return;
					cells = cellsNow();
					paint();
				};
				const [home] = touched, name = nameOf(hostid);
				await apply(seats, before, home === here.id ? `${name} está no U ${here.at}.` : `${name} foi para ${rackName(here.id)}, U ${here.at}.`,
					['Desfazer', async () => { await apply(before, seats, 'Voltou ao lugar de antes.'); if (closed) this.openRow(now()); }]);
			};
			const paint = () => {
				if (closed || leaving) return;
				hosts.refresh();
				over.draw();
				const seen = [...facts.values()][0];
				time.textContent = !list.length ? '' : !seen ? 'Sem atualização' : fresh ? 'Atualizado às ' + seen.time : `Dados das ${seen.time}, atualizando…`;
				const held = names.contains(document.activeElement) && document.activeElement.dataset.rack;
				names.replaceChildren(...racks.map(({id, name}) => {
					const count = mine(id).reduce((sum, {problems}) => sum + problems.length, 0), worst = this.rackState(now(), id);
					return el('button', {type: 'button', 'data-rack': 'r:' + id, title: 'Abrir ' + name, onclick: () => choose(id)}, el('strong', {}, name), el('span', {}, el('i', {style: 'background:' + STATES[worst].color}), !mine(id).length ? 'Vazio' : count ? plural(count, 'alerta', 'alertas') : worst === 'ok' ? 'Sem alertas' : STATES[worst].label));
				}));
				if (held) names.querySelector(`[data-rack="${held}"]`)?.focus({preventScroll: true});
				if (!view?.ready) return;
				for (const {id, items} of cells) {
					this.rackPaint(view.rack(id), items, facts, stateNow);
					for (const {key, hostid, piece} of items) if (!piece) { const {state} = stateNow(hostid); view.flag(id, key, ['down', 'high'].includes(state) ? STATES[state].color : null); }
				}
				view.draw();
			};
			const cellsNow = () => racks.map(({id, ...frame}) => ({id, frame, items: this.rackItems(mine(id), facts).concat(this.pieceItems((now().info?.pieces || []).filter(({rack}) => this.rackOf(now(), rack) === id)))}));
			const build = () => {
				if (closed || leaving) return;
				cells = cellsNow();
				over.node.hidden = false;
				const mine = view = new BbDevice.Row(box, cells, this.config.device, {pick: (id) => { if (id !== null) choose(id); }, hover() {}, free: () => edit && view.ready && !saving && !leaving && !over.editing, moved: dropped,
					grip: (block, e) => {
						hint.hidden = !block;
						if (!block) return;
						const {id, at} = view.seats().get(block.hostid), {size} = block, area = box.getBoundingClientRect();
						hint.textContent = view.held && view.full != null ? `Sem espaço em ${rackName(view.full)}` : `${nameOf(block.hostid)} · ${view.held ? `${rackName(id)} · ${size > 1 ? `U ${at}–${at + size - 1}` : `U ${at}`}` : 'segure e arraste'}`;
						hint.style.left = Math.max(4, Math.min(e.clientX - area.left + 12, area.width - hint.offsetWidth - 4)) + 'px';
						hint.style.top = Math.max(4, Math.min(e.clientY - area.top + 16, area.height - hint.offsetHeight - 4)) + 'px';
					}, blink: () => this.anim.enabled,
					cover: () => !over.node.hidden && getComputedStyle(over.node).position === 'absolute' ? over.node.offsetWidth : 0,
					place: (spots) => { for (const {id, x, y, wide} of spots) { const label = names.querySelector(`[data-rack="r:${id}"]`); if (label) { label.classList.toggle('bb-row-thin', wide < 100); label.style.maxWidth = Math.max(60, wide + 8) + 'px'; label.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(44, y - 8))}px) translate(-50%, -100%)`; } } }});
				paint();
				return mine.load((part) => { if (view === mine) state.textContent = `Carregando os racks… ${Math.round(part * 100)}%`; }).then(() => {
					if (closed || view !== mine) return;
					view.ready = true;
					view.moving = placing;
					state.hidden = true;
					if (side === 'back') view.face('back', false);
					drawLegend();
					paint();
				});
			};
			const failed = (e) => { console.error(e); if (!closed) state.textContent = 'Não foi possível abrir os racks em 3D neste navegador. Abra cada rack ou equipamento pelo topo.'; };
			// Local inteiro: são mais equipamentos por vez, então lê com a metade da frequência.
			const timer = setInterval(async () => {
				if (document.hidden || !view?.ready || leaving) return;
				await Promise.all([read(), over.read()]);
				paint();
			}, REFRESH * 2);
			this.root.append(back);
			node.focus();
			this.warmRack(place);
			const last = list.map(({hostid}) => [hostid, this.lastFact(hostid)]), known = last.every(([, data]) => data), reading = read();
			over.read().then(() => { if (!closed && !leaving && !over.editing) over.draw(); });
			if (known) {
				for (const [hostid, data] of last) if (!facts.has(hostid)) facts.set(hostid, data);
				build().catch(failed);
			}
			reading.then(() => {
				if (closed || leaving) return;
				const parts = (all) => all.flatMap(({items}) => items.filter(({piece}) => !piece).map(({key, model}) => key + model)).join();
				// No meio de uma mudança de lugar o desenho não é refeito.
				if (known && (saving || view?.held || parts(cellsNow()) === parts(cells))) return paint();
				view?.close();
				state.hidden = false;
				hint.hidden = true;
				return build();
			}).catch(failed);
		}

		openRack(place, rackid = null, goal = null, still = null) {
			const racks = this.racksOf(place);
			// Local com vários racks e nenhum escolhido: mostra a fileira.
			if (rackid === null && racks.length > 1) { this.openRow(place); return; }
			this.closeDevice?.();
			rackid = this.rackOf(place, rackid);
			const mine = (r) => this.rackOf(this.objects.get(place.objectid) || place, r) === rackid, {name: rackName} = racks.find(({id}) => id === rackid);
			const list = this.hostsOf(place).filter(({host_name, r}) => host_name && mine(r)), facts = new Map();
			let view = null, closed = false, side = 'front', items = [];
			const box = el('div', {class: 'bb-device-view'}), state = el('div', {class: 'bb-device-state', role: 'status'}, 'Carregando o rack…'), names = el('div', {class: 'bb-rack-names'});
			const legend = el('div', {class: 'bb-device-legend bb-rack-legend'}), tools = el('div', {}), gear = this.gearMenu(tools, 'Opções do rack'), setup = el('div', {class: 'bb-rack-setup', hidden: true}), sorter = el('div', {class: 'bb-rack-sorter', hidden: true});
			const aside = el('aside', {class: 'bb-rack-part', hidden: true, 'aria-label': 'Dados da peça'}), hint = el('div', {class: 'bb-device-hint', hidden: true});
			let sorting = null; // modo Organizar: {dirty, moved, focus, end}
			let part = null; // peça com os dados ao lado: {key, id}
			let going = false; // escolhendo o rack para onde vai o equipamento aproximado
			let frame = {...BbDevice.RACK, ...rackid ? place.info.racks.find(({id}) => id === rackid) : place.info?.frame};
			delete frame.id;
			const faces = BbUi.choices({kind: 'segments', label: 'Face', value: side, options: {front: 'Frente', back: 'Traseira'}, onchange: (value) => { side = value; if (part) setPart(null); view?.face(value); if (view?.ready) drawTools(); }});
			const time = el('span', {class: 'bb-muted'}), hosts = this.hostsBar(place, null, rackid);
			const over = this.rackOverview(place, list, facts, {
				space: () => {
					if (!view?.ready) return null;
					const {size} = view.frameNow;
					return {size, free: size - view.inside().reduce((sum, block) => sum + block.size, 0)};
				},
				zoom: (hostid) => {
					const item = items.find((one) => one.hostid === hostid);
					if (view?.ready && item) { node.focus({preventScroll: true}); zoom(item.key); }
				}
			});
			const edit = this.config.can_edit && this.mode === 'view', change = () => {
				const now = this.objects.get(place.objectid);
				close();
				if (now) this.objectForm(clone(now));
			};
			const node = el('div', {class: 'bb-device', role: 'dialog', 'aria-modal': 'true', 'aria-label': racks.length > 1 ? `${rackName} de ${place.name}` : 'Rack de ' + place.name, tabindex: '-1'},
				el('div', {class: 'bb-device-top'}, el('div', {class: 'bb-device-name'}, el('strong', {title: place.name}, place.name), el('div', {class: 'bb-device-extra'}, el('span', {class: 'bb-muted'}, plural(list.length, 'equipamento', 'equipamentos')), time)), hosts, faces, gear,
					el('button', {type: 'button', class: 'bb-icon', title: 'Fechar', 'aria-label': 'Fechar', onclick: () => { if (!unsaved()) close(); }}, icon('stop'))),
				setup, el('div', {class: 'bb-rack-main'}, el('div', {class: 'bb-device-stage'}, still, box, names, state, legend, hint), sorter, over.node, aside));
			const unsaved = () => {
				if (!sorting?.dirty()) return false;
				this.message('Salve ou cancele a organização do rack antes de sair.', true);
				return true;
			};
			// Esc desfaz um passo por vez: a configuração, a aproximação e só então a janela.
			const {back, close} = this.deviceWindow(node, () => { closed = true; clearInterval(timer); view?.close(); }, () => {
				if (gear.close()) return true;
				if (unsaved()) return true;
				if (sorting) { sorting.end(); return true; }
				if (!setup.hidden) { closeSetup(); return true; }
				if (over.editing) { over.cancel(); node.focus({preventScroll: true}); return true; }
				if (part) { setPart(null); return true; }
				if (view?.near) { zoom(); return true; }
				if (racksNow().length > 1) { this.openRow(this.objects.get(place.objectid) || place); return true; }
				return false;
			});
			node.addEventListener('pointerdown', gear.outside);
			const allPieces = () => (this.objects.get(place.objectid) || place).info?.pieces || [], piecesNow = () => allPieces().filter(({rack}) => mine(rack)), pieceItems = (all) => this.pieceItems(all);
			const open = (key) => { const {hostid, host_name, unit} = items.find((item) => item.key === key); this.openDevice(hostid, host_name, unit); };
			// Embaixo: o equipamento de que a câmera se aproximou, ou a dica do que fazer.
			const drawTools = () => {
				gear.hidden = !view?.ready && !edit;
				if (!view?.ready) { tools.replaceChildren(...edit ? [this.gearOption('edit', 'Editar local', change, 'Nome, lugar e equipamentos')] : []); return; }
				const {doors, sides, opened, bare, near} = view.parts(), focus = tools.contains(document.activeElement) && document.activeElement.dataset.key, item = near && items.find(({key}) => key === near);
				const tool = (key, name, text, run, note) => { const node = this.gearOption(name, text, run, note); node.dataset.key = key; return node; };
				const looks = [
					doors && !bare.doors && tool('open', 'door', opened ? 'Fechar a porta' : 'Abrir a porta', () => view.set({opened: !opened})),
					doors && tool('doors', 'doorless', bare.doors ? 'Pôr as portas' : 'Tirar as portas', () => view.set({bare: {doors: !bare.doors}})),
					sides && tool('sides', 'sides', bare.sides ? 'Pôr as laterais' : 'Tirar as laterais', () => view.set({bare: {sides: !bare.sides}}))
				].filter(Boolean), saved = edit && !sorting ? [
					tool('sort', 'sort', 'Organizar', () => arrange(), 'O U de cada um e outras peças'),
					tool('sensors', 'sensor', 'Sensores do local', () => { gear.close(); if (!setup.hidden) closeSetup(); if (view.near) zoom(); over.editSensors(); }, 'Temperatura e energia no resumo'),
					tool('setup', 'rack', 'Configurar o rack', () => { gear.close(); setup.hidden ? openSetup() : closeSetup(); }, 'Nome, tamanho em U, portas e laterais'),
					racksNow().length < 8 && tool('add', 'rack', 'Adicionar rack', () => { gear.close(); if (!setup.hidden) closeSetup(); openSetup(true); }, 'Outro rack neste mesmo local'),
					tool('edit', 'edit', 'Editar local', change, 'Nome, lugar e equipamentos')
				].filter(Boolean) : [];
				tools.replaceChildren(...looks.length ? [el('h5', {}, 'Só na sua tela'), ...looks] : [], ...saved.length ? [el('h5', {}, 'Para todos'), ...saved] : []);
				gear.hidden = !tools.children.length;
				if (focus) tools.querySelector(`[data-key="${focus}"]`)?.focus({preventScroll: true});
				legend.replaceChildren(...item && going ? [el('strong', {}, item.name), el('span', {}, 'Levar para'), ...racksNow().filter(({id}) => id !== rackid).map(({id, name}) => button(name, () => send(item, id))), button('Cancelar', () => { going = false; drawTools(); }, 'btn-link')]
					: item ? [el('strong', {}, item.name), !item.piece && button('Abrir equipamento', () => open(near), ''), edit && button('Mudar o U', () => arrange(item.hostid)), edit && racksNow().length > 1 && button('Mudar de rack', () => { going = true; drawTools(); legend.querySelector('button')?.focus({preventScroll: true}); }), button('Ver o rack todo', () => zoom()), !part && item.model && el('span', {class: 'bb-device-tip'}, 'Clique numa porta para ver os dados dela.')].filter(Boolean)
					: sorting ? [el('span', {}, 'Arraste um equipamento para mudar o U. Arraste fora dele para girar.')] : !items.length ? [el('span', {}, 'Arraste para girar.')] : [edit && button('Mover equipamentos', () => arrange()), items.some(({u}) => u == null) ? el('span', {}, 'Equipamento sem U informado fica em posição automática.') : el('span', {class: 'bb-device-tip'}, 'Clique num equipamento para aproximar. Arraste para girar.'), edit && el('span', {class: 'bb-device-tip'}, 'Ctrl + clique e arraste muda o U.')].filter(Boolean));
				// O botão usado some da tela: sem isto, o Esc deixaria de funcionar.
				if (!node.contains(document.activeElement)) node.focus({preventScroll: true});
			};
			// Entra no modo Organizar, já com o U deste equipamento escolhido.
			const arrange = (hostid) => {
				gear.close();
				if (!setup.hidden) closeSetup();
				openSorter();
				if (hostid) sorting.focus(hostid);
			};
			// Aproxima de um equipamento, ou volta ao rack todo, e fecha os dados da peça.
			const zoom = (key = null) => {
				part = null;
				going = false;
				aside.hidden = true;
				// Antes de mexer a câmera: ela conta com o espaço que o resumo ocupa.
				over.node.hidden = !!key || !!sorting;
				view.mark(null, null);
				view.zoom(key);
			};
			/* Dados de uma porta, fonte ou ventilador ao lado do rack. */
			const setPart = (next) => {
				const same = part && next && part.key === next.key && part.id === next.id;
				if (same) return;
				if (!next) { zoom(view.near); node.focus({preventScroll: true}); return; }
				const moved = !part || part.key !== next.key;
				part = next;
				aside.hidden = false;
				aside.scrollTop = 0;
				hint.hidden = true;
				view.mark(next.key, next.id);
				drawPart();
				this.readWires(items.find(({key}) => key === next.key).hostid).then(() => { if (!closed && part === next) drawPart(); });
				if (moved) view.zoom(next.key);
			};
			// O outro lado da ligação: aqui mesmo, no outro rack deste local ou, se não der, na janela dele.
			const goPeer = (host, peer) => {
				const now = this.objects.get(place.objectid) || place, there = this.hostsOf(now).find((one) => one.host_name && String(one.hostid) === String(host.hostid));
				if (there && !mine(there.r)) { this.openRack(now, this.rackOf(now, there.r), {host, peer}); return; }
				for (const item of items) {
					if (item.hostid !== host.hostid || !item.model || !facts.get(item.hostid)) continue;
					const [id] = [...reader(item).ports()].find(([, port]) => samePort(port, peer)) || [];
					if (id) { setPart({key: item.key, id}); return; }
				}
				this.openDevice(host.hostid, host.name, null, peer);
			};
			const charts = {}, chartOf = (kind) => charts[kind] ??= new TrafficChart((params) => this.request('bbmap.history', params), {height: {traffic: 196, charge: 150}[kind] || 110, ranges: false, rich: true});
			const drawPart = () => {
				if (!part) return;
				const item = items.find(({key}) => key === part.key), data = facts.get(item.hostid), slot = BbDevice.slots(item.kit).find(({id}) => id === part.id);
				// A placa saiu: não há mais o que mostrar dela.
				if (!data || !slot) { zoom(view.near); return; }
				const {ports, uses, itemsOf, titleOf, note, old} = reader(item), focus = aside.contains(document.activeElement) && document.activeElement, scroll = aside.scrollTop;
				const alerts = (ids) => {
					const found = data.alerts.filter(({items}) => items.some(({itemid}) => ids.includes(itemid)));
					return found.length > 0 && el('div', {class: 'bb-part-alerts'}, found.map(alertRow));
				};
				const head = (title, now, text) => el('div', {class: 'bb-part-head'},
					el('div', {}, el('strong', {}, title), now && el('span', {class: 'bb-part-state', style: '--chip: ' + now.color}, now.label), el('span', {class: 'bb-muted'}, [text, item.name].filter(Boolean).join(' · '))),
					el('button', {type: 'button', class: 'bb-icon', title: 'Fechar os dados', 'aria-label': 'Fechar os dados', onclick: () => setPart(null)}, icon('stop')));
				const block = (title, ...content) => el('section', {}, title && el('div', {class: 'bb-over-top'}, el('h5', {}, title)), ...content);
				const table = (list) => el('dl', {class: 'bb-device-items'}, list.filter(({twin}) => !twin).map((one) => el('div', {}, el('dt', {}, one.name), el('dd', {}, one.value === null ? 'Sem dado' : one.value + old(one.age)))));
				const periods = (shown) => BbUi.choices({label: 'Período dos gráficos', kind: 'segments', value: String(chartOf(shown[0]).hours), options: TrafficChart.RANGES, onchange: (value) => {
					for (const [kind, chart] of Object.entries(charts)) if (shown.includes(kind)) chart.setHours(value); else chart.hours = +value;
				}});
				const portPart = () => {
					const port = ports().get(slot.id);
					if (!port) return [head(titleOf(slot)), el('p', {class: 'bb-muted'}, 'O Zabbix não tem itens desta porta.')];
					const used = uses(port), ids = port.itemids, flow = ids.in || ids.out, light = ids.rx || ids.tx;
					const now = port.state === 'down' ? {color: STATES[used.length || port.problems.length ? 'down' : 'unknown'].color, label: 'Sem link'} : STATES[port.state];
					// Potência normal, se a porta for de uma rota que tem essa referência.
					const normal = used.flatMap(({links}) => links.flatMap((link) => [link.a, link.b])).find((end) => end?.ref && String(end.hostid) === String(item.hostid) && end.keys?.rx && portName(end) === portName(port, port))?.ref.rx ?? null;
					const shown = [flow && 'traffic', ids.rx && 'rx', ids.tx && 'tx'].filter(Boolean), ranges = shown.length > 0 && periods(shown);
					const link = (list) => 'history.php?action=batchgraph&graphtype=0&' + list.filter(Boolean).map((id) => `itemids[${id}]=${id}`).join('&');
					const traffic = flow && chartOf('traffic');
					traffic?.show('traffic', {in: ids.in, out: ids.out}, port);
					// Cada potência no próprio quadro: RX e TX têm escalas diferentes.
					const power = (kind, role, value, usual) => { const chart = chartOf(kind); chart.show('light', {[role]: ids[kind]}, {[role]: value}, usual); return el('div', {class: 'bb-flow'}, chart.top, chart.body); };
					const use = port.util !== undefined ? meter('Uso da porta', {value: port.util.toLocaleString('pt-BR') + ' %', share: port.util, level: port.util >= 80 ? 'high' : 'ok'}) : port.speed && meter('Velocidade', {value: port.speed});
					const wire = this.wireRow(item.hostid, port, goPeer);
					return [head(titleOf(slot, port), now, note(port)), alerts([...Object.values(ids), ...(port.reads || []).map(({itemid}) => itemid)]),
						port.onu && block('ONUs', el('div', {class: 'bb-part-onus'}, onuCells(port.onu).map(([title, value]) => el('div', {}, el('strong', {}, value), el('span', {class: 'bb-muted'}, title))))),
						(flow || use) && el('section', {class: 'bb-flow'}, el('div', {class: 'bb-over-top'}, el('h5', {}, 'Tráfego'), flow && ranges),
							el('div', {class: 'bb-part-now'}, traffic && traffic.top, use && el('div', {class: 'bb-part-use'}, use, port.util !== undefined && port.speed && el('small', {class: 'bb-muted'}, 'de ' + port.speed))), traffic && traffic.body),
						light && el('section', {}, el('div', {class: 'bb-over-top'}, el('h5', {}, 'Potência óptica'), !flow && ranges), el('div', {class: 'bb-part-pair'}, ids.rx && power('rx', 'in', port.rx, normal), ids.tx && power('tx', 'out', port.tx, null))),
						port.reads?.length > 0 && block('Módulo óptico', table(ponReads(port))),
						(wire || used.length > 0) && block('Ligação', wire, used.length > 0 && el('div', {class: 'bb-device-uses'}, el('span', {class: 'bb-muted'}, 'No mapa'), used.map((object) => button(object.name, () => { close(); this.onObjectClick(object.objectid, true); })))),
						shown.length > 0 && el('div', {class: 'bb-links'}, flow && el('a', {href: link([ids.in, ids.out]), target: '_blank'}, 'Tráfego no Zabbix'), light && el('a', {href: link([ids.rx, ids.tx]), target: '_blank'}, 'Potência no Zabbix'))];
				};
				const numbers = (own) => new Map(own.filter(({read, twin, value}) => read && !twin && value !== null).map((one) => [one.read, one])), comma = (one) => one.value.replace(/(\d)\.(\d)/, '$1,$2');
				/* Fonte de -48 V: a distribuição mostra a energia do local; o retificador e a controladora, o que é deles. */
				const feedPart = (own) => {
					const by = numbers(own), all = numbers(data.parts.filter(({kind}) => kind === 'feed' || kind === 'smu')), main = slot.type === 'feed', get = (read) => by.get(read) || (main ? all.get(read) : null);
					const late = (...reads) => { const one = reads.map(get).find((one) => one && old(one.age)); return one ? el('span', {class: 'bb-muted'}, old(one.age).trim()) : false; };
					const plots = (main ? [['volts', 'in', 'dc'], ['amps', 'in', 'amps'], ['mains', 'in', 'ac'], ['load', 'in', 'load']] : slot.type === 'smu' ? [['load', 'in', 'load']]
						: [['amps', 'in', 'rectifier.amps'], ['temp', 'out', 'rectifier.temp'], ['volts', 'in', 'rectifier.dc'], ['mains', 'in', 'rectifier.ac']]).filter(([,, read]) => get(read));
					const drawn = plots.map(([kind, role, read]) => { const chart = chartOf(kind); chart.show(kind, {[role]: get(read).itemid}, {[role]: comma(get(read))}); return el('div', {class: 'bb-flow'}, chart.top, chart.body); });
					const facts_ = main ? [['ac_state', 'Rede elétrica'], ['cells', 'Baterias'], ['soc', 'Carga da bateria'], ['hold', 'Autonomia'], ['watts', 'Potência'], ['ac_day', 'Com energia em 24 h']].filter(([read]) => get(read)) : [];
					const cuts = own.filter(({read}) => read === 'lvd'), used = new Set([...plots.map(([,, read]) => read), ...facts_.map(([read]) => read), 'lvd']);
					const rest = own.filter(({read}) => !used.has(read)).map((one) => ({...one, name: one.name.replace(/^Retificador \d+: (.)/, (all, first) => first.toUpperCase())}));
					const bad = (read) => read === 'ac_state' ? get(read).value !== 'Normal' : read === 'cells' && get(read).value === 'Em descarga';
					return [facts_.length > 0 && el('section', {}, el('div', {class: 'bb-over-top'}, el('h5', {}, 'Energia'), late(...facts_.map(([read]) => read))), el('div', {class: 'bb-over-reads'}, el('div', {}, facts_.map(([read, name]) => el('div', {class: 'bb-over-read' + (bad(read) ? ' bb-over-bad' : '')}, el('span', {}, name), el('strong', {}, comma(get(read)))))))),
						drawn.length > 0 && el('section', {}, el('div', {class: 'bb-over-top'}, el('h5', {}, main ? 'Saída e rede' : 'Gráficos'), late(...plots.map(([,, read]) => read)), periods(plots.map(([kind]) => kind))), [0, 2].filter((i) => drawn[i]).map((i) => el('div', {class: 'bb-part-pair'}, drawn.slice(i, i + 2)))),
						cuts.length > 0 && block('Corte por tensão baixa', el('ul', {class: 'bb-part-checks'}, cuts.map((one) => {
							const state = one.value === null || old(one.age) ? 'unknown' : one.value === 'Normal' ? 'ok' : 'down';
							return el('li', {class: state === 'down' ? 'bb-over-bad' : ''}, el('i', {style: 'background: ' + STATES[state].color}), el('span', {}, one.name), el('strong', {}, one.value === null ? 'Sem dado' : one.value + old(one.age)));
						}))),
						rest.length > 0 && block('Outras leituras', table(rest))];
				};
				/* Bateria: a energia do local em números, a evolução em gráficos e os alarmes juntos no fim. */
				const batteryPart = (own) => {
					const by = numbers(own), get = (read) => by.get(read), text = comma;
					const late = (...reads) => { const one = reads.map(get).find((one) => one && old(one.age)); return one ? el('span', {class: 'bb-muted'}, old(one.age).trim()) : false; };
					const plot = (kind, roles) => {
						const chart = chartOf(kind), found = Object.entries(roles).filter(([, read]) => get(read));
						chart.show(kind, Object.fromEntries(found.map(([role, read]) => [role, get(read).itemid])), Object.fromEntries(found.map(([role, read]) => [role, text(get(read))])));
						return chart;
					};
					const frame = (kind, roles) => { const chart = plot(kind, roles); return el('div', {class: 'bb-flow'}, chart.top, chart.body); };
					const shown = [get('charge') && 'charge', get('temp') && 'temp', get('current') && 'amps', (get('out') || get('volts')) && 'volts'].filter(Boolean);
					const ranges = shown.length > 0 && periods(shown), over = (title, first, ...reads) => el('div', {class: 'bb-over-top'}, el('h5', {}, title), late(...reads), first && ranges);
					const facts_ = [['ac', 'Rede elétrica', 'Sem energia'], ['state', 'Situação', 'Offline'], ['left', 'Autonomia'], ['outages', 'Quedas em 24 h'], ['outage_time', 'Sem energia em 24 h']].filter(([read]) => get(read));
					const health = get('health'), share = health && parseFloat(health.value), charge = get('charge') && plot('charge', {in: 'charge'});
					const checks = own.filter(({read, twin}) => !twin && /^(alarm|protection)\./.test(read || '')), other = own.filter(({read, twin}) => !read && !twin);
					const warm = [get('temp') && frame('temp', {out: 'temp'}), get('current') && frame('amps', {in: 'current'})].filter(Boolean);
					return [facts_.length > 0 && el('section', {}, over('Energia', false, ...facts_.map(([read]) => read)), el('div', {class: 'bb-over-reads'}, el('div', {}, facts_.map(([read, name, bad]) => el('div', {class: 'bb-over-read' + (get(read).value === bad ? ' bb-over-bad' : '')}, el('span', {}, name), el('strong', {}, text(get(read))), get(read).note && el('small', {class: 'bb-muted'}, get(read).note)))))),
						charge && el('section', {class: 'bb-flow'}, over('Carga', true, 'charge', 'health'), el('div', {class: 'bb-part-now'}, charge.top, health && el('div', {class: 'bb-part-use'}, meter('Saúde', {value: text(health), share, level: share < 60 ? 'down' : share < 80 ? 'high' : 'ok'}))), charge.body),
						warm.length > 0 && el('section', {}, over(get('temp') ? get('current') ? 'Temperatura e corrente' : 'Temperatura' : 'Corrente', !charge, 'temp', 'current'), el('div', {class: 'bb-part-pair'}, warm)),
						(get('out') || get('volts')) && el('section', {class: 'bb-part-volts'}, over('Tensão', !charge && !warm.length, 'out', 'volts'), el('div', {class: 'bb-part-pair'}, frame('volts', {in: 'out', out: 'volts'}))),
						checks.length > 0 && block('Alarmes e proteções', el('ul', {class: 'bb-part-checks'}, checks.map((one) => {
							const state = one.value === null || old(one.age) ? 'unknown' : one.value === 'Normal' ? 'ok' : 'down';
							return el('li', {class: state === 'down' ? 'bb-over-bad' : ''}, el('i', {style: 'background: ' + STATES[state].color}), el('span', {}, one.name.replace(/^Alarme de (.)/, (all, first) => first.toUpperCase())), el('strong', {}, one.value === null ? 'Sem dado' : one.value + old(one.age)));
						}))),
						other.length > 0 && block('Outras leituras', table(other))];
				};
				const piecePart = () => {
					const {items: own, shared} = itemsOf(slot), health = BbDevice.partHealth(slot, own);
					return [head(titleOf(slot), health && {color: STATES[health].color, label: health === 'ok' ? 'Normal' : 'Com problema'}, slot.about), alerts(own.map(({itemid}) => itemid)),
						slot.spare && el('p', {class: 'bb-muted'}, slot.spare),
						...own.length && ENERGY.includes(slot.type) ? slot.type === 'battery' ? batteryPart(own) : feedPart(own) : [own.length ? block('Leituras', table(own)) : el('p', {class: 'bb-muted'}, `O Zabbix não tem itens ${OF_PART[slot.type]}.` + (slot.type === 'rectifier' ? ' Os números do conjunto estão na distribuição e na controladora.' : ''))],
						shared.length > 0 && block('Sem número no nome do item', table(shared))];
				};
				aside.replaceChildren(...(BbDevice.isPort(slot.type) ? portPart() : piecePart()).filter(Boolean));
				aside.scrollTop = scroll;
				if (focus) (focus.isConnected ? focus : aside.querySelector('button')).focus({preventScroll: true});
			};
			const closeSetup = (back = true) => {
				node.focus({preventScroll: true});
				setup.hidden = true;
				if (back) { view.title = plateOf(frame); view.arrange(frame); }
				drawTools();
			};
			// Cada mudança já aparece no desenho; só vale para todos depois de salvar.
			const racksNow = () => this.racksOf(this.objects.get(place.objectid) || place);
			// A placa em cima do rack: o nome dado a ele ou, com vários racks, o número.
			const plateOf = ({name}) => name || (racksNow().length > 1 ? `Rack ${racksNow().findIndex(({id}) => id === rackid) + 1}` : '');
			// Grava os racks do local e guarda o mesmo aqui, sem esperar a próxima leitura do mapa.
			const saveRacks = async (info) => {
				await this.edit('save_info', {objectid: place.objectid, info});
				const now = this.objects.get(place.objectid), {spot, ...rest} = info;
				if (!now) return;
				now.info = {...now.info, ...rest};
				if (spot) for (const host of now.hosts || [now]) { if (spot[host.hostid]) host.r = spot[host.hostid]; else delete host.r; }
			};
			const spotNow = (now) => Object.fromEntries(this.hostsOf(now).filter(({r}) => this.rackOf(now, r)).map(({hostid, r}) => [hostid, r]));
			const removeRack = async () => {
				const now = this.objects.get(place.objectid) || place, rest = now.info?.racks || [];
				if (rackid) await saveRacks({racks: rest.filter(({id}) => id !== rackid)});
				else {
					// Sem o primeiro, o segundo passa a ser o primeiro: o que está nele perde a marca.
					const [{id: first, ...frame}, ...racks] = rest, pieces = allPieces().map(({rack, ...piece}) => rack && rack !== first ? {...piece, rack} : piece);
					await saveRacks({frame, racks, pieces, spot: Object.fromEntries(Object.entries(spotNow(now)).filter(([, id]) => id !== first))});
				}
				if (!closed) this.openRack(this.objects.get(place.objectid) || place);
				this.message('Rack removido.');
			};
			const openSetup = (fresh = false) => {
				if (view.near) zoom();
				const count = racksNow().length, many = count > 1, title = el('input', {type: 'text', class: 'bb-rack-title', maxLength: 40, value: fresh ? '' : frame.name || '', placeholder: fresh ? `Rack ${count + 1}` : plateOf({}) || 'Sem nome', oninput: () => { if (!fresh) show(); }});
				const draft = {...frame}, size = el('input', {type: 'text', inputMode: 'numeric', maxLength: 2, value: String(frame.size)});
				const error = el('span', {class: 'bb-error-text', role: 'alert'});
				const show = () => {
					const at = Number(size.value), whole = Number.isInteger(at) && at >= 4 && at <= 60, fit = whole && (fresh || (view.title = plateOf({name: title.value.trim()}), view.arrange({...draft, size: at})));
					error.textContent = !whole ? 'O tamanho vai de 4 a 60 U.' : fit ? '' : 'Os equipamentos deste local não cabem nesse tamanho.';
					if (fit) draft.size = at;
					save.disabled = !fit;
					doors.forEach((node) => { node.hidden = draft.kind !== 'closed'; });
					drawTools();
				};
				const pick = (key, label, options) => this.field(label, BbUi.choices({kind: 'segments', label, value: String(draft[key]), options, onchange: (value) => { draft[key] = key === 'sides' ? value === 'true' : value; show(); }}));
				const DOOR = {glass: 'Vidro', mesh: 'Tela', none: 'Sem porta'}, doors = [pick('front', 'Porta da frente', DOOR), pick('back', 'Porta de trás', DOOR), pick('sides', 'Laterais', {true: 'Com', false: 'Sem'})];
				const save = button('Salvar', async () => {
					save.disabled = true;
					try {
						delete draft.name;
						if (title.value.trim()) draft.name = title.value.trim();
						const others = (this.objects.get(place.objectid) || place).info?.racks || [];
						if (fresh) {
							const id = 'r' + Math.random().toString(36).slice(2, 10);
							await saveRacks({racks: [...others, {id, ...draft}]});
							if (!closed) this.openRack(this.objects.get(place.objectid) || place, id);
							this.message('Rack adicionado.');
							return;
						}
						await saveRacks(rackid ? {racks: others.map((rack) => rack.id === rackid ? {id: rackid, ...draft} : rack)} : {frame: draft});
						frame = draft;
						if (closed) return;
						closeSetup(false);
						hosts.refresh();
						this.message('Rack salvo.');
					}
					catch (e) { save.disabled = false; this.message(e.message, true); }
				}, '');
				size.addEventListener('input', show);
				// Conta também quem está fora do rack e os hosts que esta pessoa não pode ver.
				const used = this.hostsOf(this.objects.get(place.objectid) || place).some(({r}) => mine(r)) || piecesNow().length > 0;
				const remove = !fresh && count > 1 && (used ? el('span', {class: 'bb-muted'}, 'Para remover este rack, tire antes os equipamentos e as peças dele.')
					: this.confirmButton('Remover rack', 'Remover mesmo?', async () => { try { await removeRack(); } catch (e) { this.message(e.message, true); } }));
				setup.replaceChildren(this.field(fresh ? 'Nome do rack novo' : 'Nome do rack', title), this.field('Tamanho (U)', size), pick('kind', 'Modelo', {closed: 'Fechado', open: 'Aberto'}), ...doors, el('div', {class: 'bb-rack-save'}, save, button('Cancelar', () => closeSetup()), ...remove ? [remove] : [], error));
				setup.hidden = false;
				show();
				(fresh ? title : size).focus();
			};
			/* U de cada host para gravar. Quem esta pessoa não pode ver continua onde estava; "gone": os que vão para outro rack. */
			const rackSeats = (now, seats, gone = new Map()) => {
				const rack = {};
				for (const {hostid, u} of this.hostsOf(now)) if (gone.has(hostid)) continue; else if (seats.has(hostid)) rack[hostid] = seats.get(hostid); else if (u != null) rack[hostid] = u;
				return rack;
			};
			// Depois de gravar: o mesmo aqui, sem esperar a próxima leitura do mapa.
			const keepSeats = (now, rack, gone = new Map()) => {
				if (now.info?.rack) delete now.info.rack;
				for (const host of [...now.hosts || [now], ...items]) if (host.hostid in rack) host.u = rack[host.hostid]; else if (gone.has(host.hostid)) host.u = null;
			};
			/* Ctrl + arrastar: o equipamento foi solto em outro U. Grava na hora e oferece desfazer. */
			let saving = false;
			const dropped = async (hostid) => {
				// "u" ainda é o de antes. Quem estava em posição automática passa a ter um U, para não sair do lugar.
				const before = new Map([...view.blocks].map(([id, {u}]) => [id, u])), item = items.find((one) => one.hostid === hostid), name = item.name || BbDevice.PIECES[item.piece.type].name;
				const store = async (seats) => {
					const now = this.objects.get(place.objectid) || place, rack = rackSeats(now, new Map([...seats].filter(([, u]) => u != null)));
					// Ao desfazer, quem não tinha U volta à posição automática.
					for (const [id, u] of seats) if (u == null) delete rack[id];
					const pieces = allPieces().map((piece) => seats.has('piece:' + piece.id) ? {...piece, u: seats.get('piece:' + piece.id)} : piece);
					await saveRacks({rack, pieces});
					keepSeats(now, rack, new Map([...seats].filter(([, u]) => u == null)));
					for (const one of items) if (one.piece && seats.has(one.hostid)) one.u = seats.get(one.hostid);
				};
				const apply = async (seats, back, done) => {
					if (saving) return;
					saving = true;
					view.seat(seats);
					try { await store(seats); this.message(...done); }
					catch (e) { if (!closed) view.seat(back); this.message(e.message, true); }
					saving = false;
					if (!closed) { drawTools(); paint(); }
				};
				const seats = view.seats(), u = seats.get(hostid);
				await apply(seats, before, [`${name} está no U ${u}.`, false, ['Desfazer', () => { if (!closed && !sorting && setup.hidden) apply(before, seats, ['Voltou ao lugar de antes.']); }]]);
			};
			/* Leva o equipamento aproximado para outro rack, em posição automática, e mostra esse rack. */
			const send = async ({hostid, piece, host_name, name}, id) => {
				if (saving) return;
				saving = true;
				try {
					const now = this.objects.get(place.objectid) || place, before = new Map(), seats = new Map(), here = view.seats();
					// Os que ficam não saem do lugar.
					for (const [one, {u}] of view.blocks) { before.set(one, {id: rackid, u}); seats.set(one, {id: rackid, u: here.get(one)}); }
					seats.set(hostid, {id, u: piece ? this.freeUnit(now, allPieces(), id, piece.size) : null});
					const open = (to) => { if (this.objects.has(place.objectid)) this.openRack(this.objects.get(place.objectid), to); };
					await this.saveSeats(place, seats);
					if (!closed) open(id);
					this.message(`${piece ? name : host_name} foi para ${racksNow().find((rack) => rack.id === id).name}.`, false, ['Desfazer', async () => {
						try { await this.saveSeats(place, before); open(rackid); this.message('Voltou ao lugar de antes.'); }
						catch (e) { this.message(e.message, true); }
					}]);
				}
				catch (e) { this.message(e.message, true); }
				saving = false;
			};
			/* Organizar: arrastar no desenho ou escrever o U na lista. Só vale para todos depois de salvar. */
			const openSorter = () => {
				if (view.near) zoom();
				if (over.editing) over.cancel();
				over.node.hidden = true;
				const shut = !view.opened;
				view.set({opened: true});
				const before = new Map([...view.blocks].map(([hostid, {u}]) => [hostid, u])), start = view.seats(), tall = view.frameNow.size;
				// Quem estava em posição automática passa a ter um U, para não sair do lugar quando outro se mexe.
				let seats = new Map(start);
				view.seat(seats);
				const saved = piecesNow(), kindsOf = (all) => JSON.stringify(all.map(({id, type, size, name}) => [id, type, size, name]));
				let pieces = saved, choosing = null; // quem está escolhendo outro rack
				const others = racksNow().filter(({id}) => id !== rackid), moves = new Map(); // hostid => rack para onde vai
				const setPieces = (all) => {
					pieces = all;
					items = [...items.filter(({piece}) => !piece), ...pieceItems(all)];
					view.pieces(pieceItems(all));
				};
				const pieceOf = (hostid) => pieces.find(({id}) => 'piece:' + id === hostid);
				const nameOf = (hostid) => { const piece = pieceOf(hostid); return piece ? piece.name || BbDevice.PIECES[piece.type].name : list.find((host) => host.hostid === hostid).host_name; }, sizeOf = (hostid) => view.blocks.get(hostid).size;
				const rows = el('div', {class: 'bb-rack-rows'}), error = el('div', {class: 'bb-error-text', role: 'alert'}), inputs = new Map();
				const dirty = () => moves.size > 0 || kindsOf(pieces) !== kindsOf(saved) || [...inputs].some(([hostid, input]) => input.value.trim() !== String(seats.get(hostid))) || [...seats].some(([hostid, u]) => u !== (before.get(hostid) ?? start.get(hostid)));
				const fail = (text) => { error.textContent = text; save.disabled = !!text; };
				// Confere a lista inteira de uma vez: assim dá para trocar dois equipamentos de lugar.
				const check = () => {
					const next = new Map(seats), taken = new Map();
					for (const [hostid, input] of inputs) {
						const u = Number(input.value), size = sizeOf(hostid), last = tall - size + 1;
						if (!Number.isInteger(u) || u < 1 || u > last) { fail(`O U de ${nameOf(hostid)} vai de 1 a ${last}.`); return; }
						for (let i = u; i < u + size; i++) {
							if (taken.has(i)) { fail(`O U ${i} está em ${taken.get(i)} e em ${nameOf(hostid)}.`); return; }
							taken.set(i, nameOf(hostid));
						}
						next.set(hostid, u);
					}
					if (!view.seat(next)) { fail('Os equipamentos não cabem nesse lugar.'); return; }
					seats = next;
					fail('');
				};
				const move = (hostid, u) => {
					seats = new Map(seats).set(hostid, u);
					view.seat(seats);
					fail('');
					draw();
				};
				const noteOf = (hostid) => [pieceOf(hostid)?.name && BbDevice.PIECES[pieceOf(hostid).type].name, sizeOf(hostid) > 1 && `ocupa ${sizeOf(hostid)} U`].filter(Boolean).join(' · ');
				const draw = () => {
					inputs.clear();
					const row = (hostid, ...rest) => el('div', {class: 'bb-rack-row'}, el('span', {}, nameOf(hostid), noteOf(hostid) && el('small', {class: 'bb-muted'}, noteOf(hostid))), ...rest);
					const inside = [...seats].filter(([, u]) => u).sort((a, b) => b[1] - a[1]), out = [...seats].filter(([hostid, u]) => !u && !moves.has(hostid));
					const mover = (hostid) => others.length > 0 && button('Mudar de rack', () => { choosing = choosing === hostid ? null : hostid; draw(); }, 'btn-link');
					const targets = (hostid) => choosing !== hostid ? [] : [el('div', {class: 'bb-rack-targets'}, el('span', {class: 'bb-muted'}, 'Levar para'), ...others.map(({id, name}) => button(name, () => { choosing = null; moves.set(hostid, id); move(hostid, 0); }, 'btn-link')))];
					rows.replaceChildren(...inside.flatMap(([hostid, u]) => {
						const input = el('input', {type: 'text', inputMode: 'numeric', maxLength: 2, value: String(u), 'aria-label': 'U de ' + nameOf(hostid), onchange: check});
						inputs.set(hostid, input);
						return [row(hostid, el('label', {}, 'U', input), pieceOf(hostid) ? button('Apagar', () => {
							seats = new Map(seats);
							seats.delete(hostid);
							setPieces(pieces.filter((piece) => piece !== pieceOf(hostid)));
							view.seat(seats);
							fail('');
							draw();
							paint();
						}, 'btn-link') : button('Tirar', () => move(hostid, 0), 'btn-link'), mover(hostid)), ...targets(hostid)];
					}), ...moves.size ? [el('h5', {}, 'Vai para outro rack'), ...[...moves].map(([hostid, id]) => row(hostid, el('span', {class: 'bb-muted'}, others.find((rack) => rack.id === id).name), button('Desfazer', () => {
						const u = view.vacant(hostid, start.get(hostid) || tall);
						moves.delete(hostid);
						move(hostid, u);
					}, 'btn-link')))] : [], ...out.length ? [el('h5', {}, 'Fora do rack'), ...out.flatMap(([hostid]) => [row(hostid, button('Colocar', () => {
						const u = view.vacant(hostid, tall);
						if (!u) { error.textContent = `Não há espaço livre para ${nameOf(hostid)}.`; return; }
						move(hostid, u);
						sorting.focus(hostid);
					}, 'btn-link'), mover(hostid)), ...targets(hostid)])] : []);
					if (!node.contains(document.activeElement)) node.focus({preventScroll: true});
				};
				// Peça nova: entra no espaço livre mais alto, e dali se arrasta para o lugar.
				const adder = el('div', {class: 'bb-rack-adder'});
				const drawAdder = (open) => {
					if (!open) { adder.replaceChildren(button('+ Peça sem monitoramento', () => drawAdder(true), 'btn-link')); return; }
					const kind = el('select', {}, Object.entries(BbDevice.PIECES).map(([value, one]) => el('option', {value}, one.name)));
					const name = el('input', {type: 'text', maxLength: 60, placeholder: 'Opcional'}), size = el('input', {type: 'text', inputMode: 'numeric', maxLength: 2, value: '1'});
					kind.addEventListener('change', () => { size.value = String(BbDevice.PIECES[kind.value].size); });
					adder.replaceChildren(el('h5', {}, 'Nova peça'), this.field('Tipo', BbUi.menu(kind, {label: 'Tipo da peça'})), el('div', {class: 'bb-pair'}, this.field('Nome', name), this.field('Altura (U)', size)),
						el('div', {class: 'bb-rack-save'}, button('Adicionar', () => {
							const high = Number(size.value), u = Number.isInteger(high) && high >= 1 && high <= 10 && view.gap(high, tall);
							if (!u) { error.textContent = u === 0 ? `Não há ${plural(high, 'U livre', 'U livres juntos')} neste rack.` : 'A altura vai de 1 a 10 U.'; return; }
							if (pieces.length >= 60) { error.textContent = 'Um rack aceita até 60 peças.'; return; }
							if (allPieces().length - saved.length + pieces.length >= 240) { error.textContent = 'Um local aceita até 240 peças.'; return; }
							const id = Math.random().toString(36).slice(2, 10) || 'a';
							setPieces([...pieces, {id, type: kind.value, size: high, u, name: name.value.trim()}]);
							seats = new Map(seats).set('piece:' + id, u);
							view.seat(seats);
							fail('');
							draw();
							drawAdder(false);
							paint();
							sorting.focus('piece:' + id);
						}, ''), button('Cancelar', () => drawAdder(false), 'btn-link')));
					adder.querySelector('button')?.focus({preventScroll: true});
				};
				const end = () => {
					sorting = null;
					view.sorting = false;
					if (shut) view.set({opened: false});
					over.node.hidden = false;
					sorter.hidden = true;
					sorter.replaceChildren();
					hosts.hidden = false;
					node.focus({preventScroll: true});
					drawTools();
				};
				const cancel = () => { if (pieces !== saved) setPieces(saved); view.seat(before); end(); paint(); };
				const save = button('Salvar', async () => {
					save.disabled = true;
					try {
						const now = this.objects.get(place.objectid) || place, rack = rackSeats(now, seats, moves);
						// No outro rack, o equipamento entra em posição automática e a peça, no U livre mais alto que se conhece.
						const placed = allPieces().filter(({rack}) => !mine(rack)), free = (id, size) => this.freeUnit(now, placed, id, size);
						for (const {rack: from, ...piece} of pieces) {
							const to = moves.get('piece:' + piece.id) ?? rackid;
							placed.push({...piece, u: moves.has('piece:' + piece.id) ? free(to, piece.size) : seats.get('piece:' + piece.id), ...to && {rack: to}});
						}
						const spot = spotNow(now);
						for (const [hostid, id] of moves) if (!hostid.startsWith('piece:')) { if (id) spot[hostid] = id; else delete spot[hostid]; }
						await saveRacks({rack, pieces: placed, ...racksNow().length > 1 && {spot}});
						keepSeats(now, rack, moves);
						if (closed) return;
						if (moves.size) { this.openRack(now, rackid); this.message('Posições salvas.'); return; }
						end();
						this.message('Posições salvas.');
					}
					catch (e) { save.disabled = false; this.message(e.message, true); }
				}, '');
				sorting = {dirty, end: cancel, focus: (hostid) => { inputs.get(hostid)?.focus({preventScroll: true}); inputs.get(hostid)?.select(); },
					moved: (hostid, u, done) => { if (done) move(hostid, u); else if (inputs.has(hostid)) inputs.get(hostid).value = String(u); }};
				view.sorting = true;
				hosts.hidden = true;
				sorter.replaceChildren(el('h4', {}, 'Organizar o rack'), el('p', {class: 'bb-muted'}, `Arraste no desenho ou escreva o U. O U 1 é o de baixo; o rack tem ${tall} U.`), rows, adder, error, el('div', {class: 'bb-rack-save'}, save, button('Cancelar', cancel)));
				sorter.hidden = false;
				draw();
				drawAdder(false);
				drawTools();
			};
			const stateNow = (hostid) => this.hostStates(this.objects.get(place.objectid) || place).find((one) => one.hostid === hostid) || {state: 'unknown', problems: []};

			let fresh = false; // false: na tela ainda está a leitura guardada
			// Poucos pedidos por vez, para não pesar no servidor. Um host que falha não impede os outros.
			const read = async () => {
				const queue = [...list], work = async () => {
					for (let host; !closed && (host = queue.shift());) {
						try {
							const data = await this.readDevice(host.hostid);
							facts.set(host.hostid, data);
							this.keepFact(host.hostid, data);
							// O arquivo do desenho já vem enquanto os outros equipamentos são lidos.
							BbDevice.warm(this.config.device, [modelOf(host.hostid)]);
						}
						catch (e) { facts.delete(host.hostid); }
					}
				};
				await Promise.all([work(), work(), work(), work()]);
				fresh = true;
			};
			const modelOf = (hostid) => this.rackModel(facts, hostid), reader = (item) => this.rackReader(facts, item);
			const paint = () => {
				if (closed) return;
				hosts.refresh();
				over.draw();
				const seen = [...facts.values()][0];
				time.textContent = !list.length ? '' : !seen ? 'Sem atualização' : fresh ? 'Atualizado às ' + seen.time : `Dados das ${seen.time}, atualizando…`;
				names.replaceChildren(...items.filter(({piece}) => !piece || piece.name).map(({key, hostid, name, piece}) => {
					if (piece) return el('button', {type: 'button', tabindex: '-1', 'data-key': key, title: 'Aproximar de ' + name, onclick: () => { if (view?.ready) sorting ? sorting.focus(hostid) : zoom(key); }}, el('span', {}, name), el('span', {class: 'bb-rack-u'}));
					const {state, problems} = stateNow(hostid);
					return el('button', {type: 'button', tabindex: '-1', 'data-key': key, title: 'Aproximar de ' + name, onclick: () => { if (!view?.ready) return; if (sorting) { sorting.focus(hostid); return; } node.focus({preventScroll: true}); zoom(key); }}, el('i', {style: 'background:' + STATES[state].color}), el('strong', {}, name), el('span', {class: 'bb-rack-u'}),
						el('span', {}, problems.length ? plural(problems.length, 'alerta', 'alertas') : state === 'ok' ? 'Sem alertas' : STATES[state].label));
				}));
				if (!view?.ready) return;
				this.rackPaint(view, items, facts, stateNow);
				view.draw();
				drawPart();
			};
			const place3d = (spots) => {
				for (const label of names.children) if (!spots.some(({key}) => key === label.dataset.key)) label.hidden = true;
				for (const {key, x, y, shown, u} of spots) {
					const label = names.querySelector(`[data-key="${CSS.escape(key)}"]`);
					if (!label) continue;
					label.hidden = !shown;
					label.querySelector('.bb-rack-u').textContent = u;
					label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateY(-50%)`;
				}
			};
			const timer = setInterval(async () => {
				if (document.hidden || !view?.ready) return;
				await Promise.all([read(), over.read()]);
				paint();
			}, REFRESH);
			this.root.append(back);
			node.focus();
			const itemsNow = () => this.rackItems(list, facts);
			const build = () => {
				if (closed) return;
				items = itemsNow().concat(pieceItems(piecesNow()));
				const pick = (key, e) => {
					if (sorting && key !== 'door') { if (key) sorting.focus(items.find((item) => item.key === key).hostid); return; }
					if (key === 'door') view.set({opened: !view.opened});
					else if (key && (key === view.near || part)) {
						const id = view.slotAt(e, key);
						if (id) setPart({key, id}); else if (key !== view.near) zoom(key);
					}
					else if (key || view.near) zoom(key);
				};
				over.node.hidden = false;
				const mine = view = new BbDevice.Rack(box, items, frame, this.config.device, {pick, change: drawTools, moved: (...what) => sorting ? sorting.moved(...what) : what[2] && dropped(what[0]), free: () => edit && !sorting && !saving && setup.hidden && !over.editing && !view?.near,
					cover: () => { const shown = [aside, over.node].find((one) => !one.hidden); return shown && getComputedStyle(shown).position === 'absolute' ? shown.offsetWidth : 0; },
					hover: (key, e) => {
						const still = items.find((one) => one.key === key && one.piece);
						const held = view.held, moving = (sorting || held || view.grabs(e)) && (held ? items.find(({hostid}) => hostid === held.hostid) : key !== 'door' && items.find((one) => one.key === key));
						const id = key && key !== 'door' && key === view.near ? view.slotAt(e, key) : null, item = id && items.find((one) => one.key === key), data = item && facts.get(item.hostid);
						view.mark(key, id, true);
						hint.hidden = !data && !still && !moving;
						if (hint.hidden) return;
						const area = box.getBoundingClientRect();
						if (moving) {
							const {at, size} = view.blocks.get(moving.hostid);
							hint.textContent = `${size > 1 ? `U ${at}–${at + size - 1}` : `U ${at}`} · ${held ? moving.piece ? moving.name : moving.host_name : 'segure e arraste'}`;
						}
						else if (still) hint.textContent = [still.piece.name, BbDevice.PIECES[still.piece.type].name].filter(Boolean).join(' · ');
						else {
							const {ports, titleOf, note} = reader(item), slot = BbDevice.slots(item.kit).find((one) => one.id === id), port = ports().get(id);
							hint.textContent = [titleOf(slot, port), port && note(port), port && (port.state === 'down' ? 'Sem link' : STATES[port.state].label)].filter(Boolean).join(' · ');
						}
						hint.style.left = Math.max(4, Math.min(e.clientX - area.left + 12, area.width - hint.offsetWidth - 4)) + 'px';
						hint.style.top = Math.max(4, Math.min(e.clientY - area.top + 16, area.height - hint.offsetHeight - 4)) + 'px';
					}, blink: () => this.anim.enabled, place: place3d});
				mine.title = plateOf(frame);
				paint();
				return mine.load((part) => { if (view === mine) state.textContent = `Carregando o rack… ${Math.round(part * 100)}%`; }).then(() => {
					if (closed || view !== mine) return;
					view.ready = true;
					state.hidden = true;
					frame = {...view.frameNow};
					if (side === 'back') view.face('back', false);
					drawTools();
					paint();
					still?.remove();
					if (goal?.add) { goal = null; openSetup(true); }
					else if (goal) { const {host, peer} = goal; goal = null; goPeer(host, peer); }
				});
			};
			const failed = (e) => {
				console.error(e);
				if (!closed) state.textContent = 'Não foi possível abrir o rack em 3D neste navegador. Abra cada equipamento pelo nome, no topo.';
			};
			// Com a última leitura de todos, o rack já é montado; a leitura nova chega em seguida e acerta o que mudou.
			this.warmRack(place);
			const last = list.map(({hostid}) => [hostid, this.lastFact(hostid)]), known = last.every(([, data]) => data), reading = read();
			over.read().then(() => { if (!closed && !over.editing) over.draw(); });
			if (known) {
				for (const [hostid, data] of last) facts.set(hostid, data);
				build().catch(failed);
			}
			reading.then(() => {
				if (closed) return;
				if (!known) return build();
				const parts = (all) => all.map(({key, model}) => key + model).join();
				// Outro equipamento ou outra unidade no lugar: o desenho é refeito. No meio de uma organização, não.
				if (sorting || saving || view?.held || parts(itemsNow()) === parts(items.filter(({piece}) => !piece))) return paint();
				part = null;
				aside.hidden = true;
				view.close();
				state.hidden = false;
				return build();
			}).catch(failed);
		}

		openDevice(hostid, name, first = null, goal = null) {
			this.closeDevice?.();
			const edit = this.config.can_edit, {MODELS, PARTS, isPort} = BbDevice;
			let data = null, model = this.devices[hostid] in MODELS ? this.devices[hostid] : null, known = null, view = null, chosen = null, unit = first, closed = false, side = 'front', tab = null;
			const opened = new Map();
			const box = el('div', {class: 'bb-device-view'}), state = el('div', {class: 'bb-device-state', role: 'status'}), hint = el('div', {class: 'bb-device-hint', hidden: true});
			const legend = el('div', {class: 'bb-device-legend'}, [['ok', 'No ar'], ['high', 'Uso alto ou alerta'], ['down', 'Com problema'], ['unknown', 'Sem dado']].map(([key, text]) => el('span', {}, el('i', {style: 'background:' + (key === 'unknown' ? '#aab0b5' : STATES[key].color)}), text)), el('span', {class: 'bb-device-tip'}, 'Clique numa peça. Arraste para girar.'));
			const stage = el('div', {class: 'bb-device-stage'}, box, state, legend, hint), sums = el('div', {class: 'bb-device-sums'}), tabs = el('div', {class: 'bb-device-tabs'}), info = el('div', {class: 'bb-device-info'}), extra = el('div', {class: 'bb-device-extra'});
			const faces = BbUi.choices({kind: 'segments', label: 'Face', value: side, options: {front: 'Frente', back: 'Traseira'}, onchange: (value) => { side = value; view?.face(value); }});
			const time = el('span', {class: 'bb-muted'});
			// Outros equipamentos do mesmo local: um botão para cada um.
			const place = this.placeOf(hostid), hosts = place && this.hostsBar(place, hostid), drawHosts = () => hosts.refresh();
			// O painel do local fica atrás desta janela: a edição dele começa daqui também.
			const change = edit && place && this.mode === 'view' && this.gearOption('edit', 'Editar local', () => {
				const now = this.objects.get(place.objectid);
				close();
				if (now) this.objectForm(clone(now));
			}, 'Nome, lugar e equipamentos');
			const gear = change && this.gearMenu(el('div', {}, change), 'Opções do equipamento');
			const node = el('div', {class: 'bb-device', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Equipamento ' + name, tabindex: '-1'},
				el('div', {class: 'bb-device-top'}, el('div', {class: 'bb-device-name'}, el('strong', {title: name}, name), extra), place && hosts, faces, gear,
					el('button', {type: 'button', class: 'bb-icon', title: 'Fechar', 'aria-label': 'Fechar', onclick: () => close()}, icon('stop'))),
				sums, tabs, stage, info);
			const {back, close} = this.deviceWindow(node, () => { closed = true; clearInterval(timer); view?.close(); }, () => gear && gear.close());
			if (gear) node.addEventListener('pointerdown', gear.outside);

			const {shape, ports, units, uses, count, itemsOf, states, traffic, titleOf, note, old} = this.deviceReader(hostid, () => ({data, model, unit}));
			const label = (port) => portName(port, port);
			// Interfaces VLAN (Vlanif102, Vlan 10): não têm lugar no desenho, só na lista.
			const vlans = () => data.ports.map((port) => ({id: 'vlan:' + port.port, port, n: label(port).match(/^(?:l3[-_ ]?)?vlan(?:-?if|-?interface)?[ ._-]*(\d+)/i)?.[1]}))
				.filter(({n}) => n !== undefined).sort((a, b) => a.n - b.n);
			// Há templates que só coletam o tráfego da VLAN: sem o item de estado, diz se está passando algo.
			const vlanState = (port) => {
				if (port.state === 'down') return port.problems.length || uses(port).length ? ['down', 'Inativa'] : ['unknown', 'Inativa'];
				if (isUp(port)) return port.problems.length ? ['high', 'Com alerta'] : [port.state, STATES[port.state].label];
				if (port.problems.length) return ['high', 'Com alerta'];
				if (port.old || port.itemids.status || (port.in ?? port.out) === undefined) return ['unknown', 'Sem dado'];
				return [port.in, port.out].some((rate) => /[1-9]/.test(rate ?? '')) ? ['ok', 'Com tráfego'] : ['unknown', 'Sem tráfego'];
			};
			const table = (items) => el('dl', {class: 'bb-device-items'}, items.filter(({twin}) => !twin).map((item) => el('div', {}, el('dt', {}, item.name), el('dd', {}, item.value === null ? 'Sem dado' : item.value + old(item.age) + (item.note ? ` (${item.note})` : '')), brief(item.problems, [item.itemid]))));
			const head = (title, chip, color, text) => el('div', {class: 'bb-device-head'},
				el('button', {type: 'button', class: 'btn-link', onclick: () => pick(null)}, tab === 'view' ? '‹ Fechar' : '‹ Voltar'), el('strong', {}, title), chip && el('span', {class: 'bb-chip', style: '--chip: ' + color}, chip), text && el('span', {class: 'bb-muted'}, text),
				tab !== 'view' && tab !== 'vlans' && el('button', {type: 'button', class: 'btn-link bb-device-find', onclick: find}, 'Ver no 3D'));
			// Da lista para o desenho, já na face em que a peça está.
			const find = () => {
				tab = 'view';
				side = BbDevice.slots(shape()).find(({id}) => id === chosen)?.side || 'front';
				faces.set(side);
				draw();
				view?.ready && view.face(side);
			};

			const cell = (title, value, note) => el('div', {}, el('span', {class: 'bb-muted'}, title), el('strong', {}, value), note && el('small', {class: 'bb-muted'}, note));
			const use = ({util}) => util === undefined ? null : el('span', {class: 'bb-device-use'}, el('span', {}, el('i', {style: `width:${Math.min(100, Math.max(1, util))}%;background:${STATES[util >= 80 ? 'high' : 'ok'].color}`})), util.toLocaleString('pt-BR') + '%');
			const mark = (key, text) => el('span', {class: 'bb-device-mark'}, el('i', {style: 'background:' + STATES[key].color}), text);
			const grid = (titles, rows, empty) => rows.length ? el('table', {class: 'bb-device-table'}, el('thead', {}, el('tr', {}, titles.map((title) => el('th', {scope: 'col'}, title)))), el('tbody', {}, rows)) : el('p', {class: 'bb-muted'}, empty);
			const portInfo = (slot, port) => {
				if (!port) return [head(titleOf(slot)), el('p', {class: 'bb-muted'}, 'O Zabbix não tem itens desta porta.')];
				const [vlan, text] = slot.vlan ? vlanState(port) : [];
				const now = vlan ? {color: STATES[vlan].color, label: text} : port.state === 'down' ? {color: STATES[uses(port).length ? 'down' : 'unknown'].color, label: 'Sem link'} : STATES[port.state];
				const chart = (roles) => roles.map((role) => port.itemids[role]).filter(Boolean), url = (ids) => 'history.php?action=batchgraph&graphtype=0&' + ids.map((id) => `itemids[${id}]=${id}`).join('&');
				const flow = chart(['in', 'out']), light = chart(['rx', 'tx']), used = uses(port);
				return [head(label(port), now.label, now.color, note(port)),
					el('div', {class: 'bb-device-cells'},
						[['↓ Download', port.in], ['↑ Upload', port.out], ['Potência RX', port.rx], ['Potência TX', port.tx]].filter(([, value]) => value).map(([title, value]) => cell(title, value)),
						port.util !== undefined ? cell('Uso', use(port), port.speed && 'de ' + port.speed) : port.speed && cell('Velocidade', port.speed)),
					port.onu && el('div', {class: 'bb-device-cells'}, onuCells(port.onu).map(([title, value]) => cell('ONUs ' + title.toLowerCase(), value))),
					brief(port.problems, [...Object.values(port.itemids), ...(port.reads || []).map(({itemid}) => itemid)]),
					port.reads?.length > 0 && table(ponReads(port)),
					this.wireRow(hostid, port, (host, peer) => this.openDevice(host.hostid, host.name, null, peer)),
					used.length > 0 && el('div', {class: 'bb-device-uses'}, el('span', {class: 'bb-muted'}, 'No mapa'), used.map((object) => button(object.name, () => { close(); this.onObjectClick(object.objectid, true); }))),
					(flow.length > 0 || light.length > 0) && el('div', {class: 'bb-links'}, flow.length > 0 && el('a', {href: url(flow), target: '_blank'}, 'Gráfico de tráfego'), light.length > 0 && el('a', {href: url(light), target: '_blank'}, 'Gráfico da potência'))];
			};
			// Tipo da fonte escolhido à mão, para quando o Zabbix não informa.
			const partKey = (slot) => `${unit ?? 0}:${slot.id}`, picked = (slot) => data.supply?.[partKey(slot)] || null;
			const setSupply = (slot, kind) => {
				const before = data.supply, supply = {...before};
				if (kind) supply[partKey(slot)] = kind; else delete supply[partKey(slot)];
				data.supply = supply;
				draw();
				this.edit('save_device', {hostid: String(hostid), model, supply}).catch((e) => { data.supply = before; draw(); this.message(e.message, true); });
			};
			const supplyInfo = (slot, items) => {
				if (slot.type !== 'power' || !(slot.dc || slot.swap)) return null;
				const told = BbDevice.supplyOf(items), own = picked(slot);
				return [edit && el('div', {class: 'bb-device-supply'}, el('span', {}, 'Tipo da fonte'),
					BbUi.choices({kind: 'segments', label: 'Tipo da fonte', value: own || '', options: {'': 'Automático', ac: 'AC', dc: 'DC'}, onchange: (value) => setSupply(slot, value)})),
				!own && !told && el('p', {class: 'bb-muted'}, 'O Zabbix não informa o tipo desta fonte, por isso ela aparece como AC.' + (edit ? ' Se for DC, escolha acima.' : '')),
				own && told && own !== told && el('p', {class: 'bb-muted'}, `O Zabbix informa ${told.toUpperCase()}. Vale a escolha feita aqui.`)];
			};
			const partInfo = (slot) => {
				const {items, shared} = itemsOf(slot), now = BbDevice.partHealth(slot, items);
				return [head(titleOf(slot), now && (now === 'ok' ? 'Normal' : 'Com problema'), now && STATES[now].color, slot.about),
					slot.spare && el('p', {class: 'bb-muted'}, slot.spare),
					supplyInfo(slot, items),
					items.length ? table(items) : el('p', {class: 'bb-muted'}, `O Zabbix não tem itens ${OF_PART[slot.type]}.`),
					shared.length > 0 && [el('h5', {}, 'Sem número no nome do item'), table(shared)]];
			};
			const isUp = (port) => ['ok', 'high'].includes(port.state);
			const listed = () => { const found = ports(); return BbDevice.slots(shape()).filter(({id}) => found.has(id)).map(({id}) => [id, found.get(id)]); };

			/* Alertas: os abertos com tudo o que o Zabbix sabe deles, e os resolvidos há pouco. */
			const alertKey = (one) => one.eventid || 't' + one.triggerid;
			const level = (one) => el('span', {class: 'bb-device-level', style: 'background:' + one.color}, one.level);
			// Peça do desenho a que o alerta se refere. O que não é de porta, fonte nem ventilador é do equipamento todo.
			const placeOf = (alert) => {
				const ids = new Set(alert.items.map(({itemid}) => itemid)), has = (port) => Object.values(port.itemids).some((id) => ids.has(id));
				const found = model && [...ports()].find(([, port]) => has(port));
				if (found) return {id: found[0], name: label(found[1]), note: note(found[1])};
				const port = data.ports.find(has);
				if (port) return {name: label(port), note: note(port)};
				const slot = model && BbDevice.slots(shape()).find((one) => !isPort(one.type) && itemsOf(one).items.some(({itemid}) => ids.has(itemid)));
				return slot ? {id: slot.id, name: titleOf(slot)} : {name: 'Equipamento'};
			};
			const goAlerts = (one) => {
				opened.set(alertKey(one), true);
				tab = 'alerts';
				pick(null);
				info.querySelector(`[data-key="${alertKey(one)}"]`)?.focus();
			};
			// Resumo dentro da porta ou da peça, com atalho para a aba.
			const brief = (problems, itemids) => {
				const found = data.alerts.filter(({items}) => items.some(({itemid}) => itemids.includes(itemid)));
				if (!found.length) return this.problems(problems);
				return el('div', {class: 'bb-device-brief'}, found.map((one) => el('div', {}, level(one), el('span', {}, one.name), el('span', {class: 'bb-muted'}, 'há ' + span(one.age)),
					model && el('button', {type: 'button', class: 'btn-link', onclick: () => goAlerts(one)}, 'Ver detalhes'))));
			};
			const alertInfo = (one, place) => {
				const times = data.history?.counts[one.triggerid], days = data.history?.days;
				const part = (title, ...nodes) => el('div', {}, el('span', {class: 'bb-muted'}, title), ...nodes);
				return el('div', {class: 'bb-device-alert'},
					el('div', {class: 'bb-device-alert-parts'},
						one.items.map((item) => part(item.name, el('strong', {}, item.value === null ? 'Sem dado' : item.value + old(item.age)),
							el('a', {href: `history.php?action=${item.numeric ? 'showgraph' : 'showvalues'}&itemids[]=${item.itemid}`, target: '_blank'}, item.numeric ? 'Gráfico' : 'Últimos valores'))),
						one.data && part('Dados do alerta', el('strong', {}, one.data)),
						days && part(`Nos últimos ${days} dias`, el('strong', {}, !times ? 'Nenhuma nova ocorrência' : (data.history.partial ? 'Pelo menos ' : '') + (times === 1 ? '1 ocorrência' : times + ' ocorrências')))),
					one.about && el('p', {}, el('span', {class: 'bb-muted'}, 'Descrição'), one.about),
					one.notes.map((entry) => el('p', {}, el('span', {class: 'bb-muted'}, [entry.time, entry.user, entry.acknowledged && 'reconheceu'].filter(Boolean).join(' · ')), entry.text)),
					el('div', {class: 'bb-links'},
						place.id && el('button', {type: 'button', class: 'btn-link', onclick: () => { chosen = place.id; find(); }}, 'Ver no 3D'),
						one.eventid && el('a', {href: `tr_events.php?triggerid=${one.triggerid}&eventid=${one.eventid}`, target: '_blank'}, 'Detalhes no Zabbix'),
						el('a', {href: `zabbix.php?action=problem.view&filter_set=1&show=2&from=now-7d&to=now&triggerids[]=${one.triggerid}`, target: '_blank'}, 'Todas as ocorrências')));
			};
			const alertTable = () => grid(['Gravidade', 'Alerta', 'Onde', 'Duração', 'Reconhecido'], data.alerts.flatMap((one) => {
				const key = alertKey(one), open = opened.get(key) ?? data.alerts.length < 3, place = placeOf(one);
				const toggle = () => { opened.set(key, !open); draw(); };
				return [
					el('tr', {class: open ? 'bb-open' : '', onclick: toggle}, el('td', {}, level(one)),
						el('td', {}, el('button', {type: 'button', class: 'btn-link', 'data-key': key, 'aria-expanded': String(open)}, one.name), one.suppressed && el('small', {class: 'bb-muted'}, 'Suprimido (manutenção ou pausa)')),
						el('td', {}, place.name, place.note && el('small', {class: 'bb-muted'}, place.note)),
						el('td', {}, span(one.age), el('small', {class: 'bb-muted'}, 'desde ' + one.since)),
						el('td', {}, one.acknowledged ? 'Sim' : 'Não')),
					open && el('tr', {class: 'bb-device-more'}, el('td', {colSpan: 5}, alertInfo(one, place)))
				].filter(Boolean);
			}), 'Nenhum alerta aberto neste equipamento.');
			const resolvedTable = () => {
				if (!data.history) return el('p', {class: 'bb-muted'}, 'Carregando os alertas resolvidos…');
				const {resolved, days} = data.history;
				return [el('h5', {}, `Resolvidos nos últimos ${days} dias`), grid(['Gravidade', 'Alerta', 'Início', 'Fim', 'Durou'], resolved.map((one) => el('tr', {}, el('td', {}, level(one)),
					el('td', {}, el('a', {href: `tr_events.php?triggerid=${one.triggerid}&eventid=${one.eventid}`, target: '_blank'}, one.name)),
					el('td', {}, one.since), el('td', {}, one.until ?? '–'), el('td', {}, one.lasted === null ? '–' : span(one.lasted)))), 'Nenhum.')];
			};
			const portTable = (rows) => grid(['Porta', 'Descrição', 'Estado', 'Download', 'Upload', 'Uso'], rows.map(([id, port]) => {
				const missing = port.state === 'down' && (port.problems.length || uses(port).length);
				return el('tr', {onclick: () => pick(id)}, el('td', {}, el('button', {type: 'button', class: 'btn-link'}, label(port))), el('td', {class: 'bb-muted'}, note(port)),
					el('td', {}, mark(port.state === 'down' ? missing ? 'down' : 'unknown' : port.problems.length ? 'high' : port.state, port.state === 'down' ? 'Sem link' : STATES[port.state].label)),
					el('td', {}, isUp(port) && port.in), el('td', {}, isUp(port) && port.out), el('td', {}, isUp(port) && use(port)));
			}), 'Nenhuma porta no ar.');
			const vlanTable = (rows) => grid(['Interface', 'Descrição', 'Estado', 'Download', 'Upload'], rows.map(({id, port}) => {
				const [key, text] = vlanState(port), flow = port.state !== 'down' && !port.old;
				return el('tr', {onclick: () => pick(id)}, el('td', {}, el('button', {type: 'button', class: 'btn-link'}, label(port))), el('td', {class: 'bb-muted'}, note(port)),
					el('td', {}, mark(key, text)), el('td', {}, flow && port.in), el('td', {}, flow && port.out));
			}), 'Nenhuma interface VLAN.');
			// Uma linha por peça: "Fonte 0/PWR1: status" e "Fonte 0/PWR1: potência" são da mesma.
			const partTable = () => {
				const groups = new Map(), twin = new Map(Object.keys(PARTS).flatMap((kind) => [...BbDevice.twins(data.parts, kind, count(kind))]));
				for (const part of data.parts.filter(({kind}) => kind !== 'health')) {
					const [, own, reading] = part.name.match(/^(.+?):\s+(.+)$/) || [null, part.name, ''], card = part.slot !== undefined && BbDevice.slots(shape()).find(({at}) => at === part.slot), name = card ? card.title : twin.has(part) ? `${PARTS[part.kind]} ${twin.get(part)}` : own;
					groups.set(name, [...groups.get(name) || [], {...part, reading}]);
				}
				return grid(['Peça', 'Situação', 'Leituras'], [...groups].filter(([, items]) => items.some(({value, problems}) => value !== null || problems.length)).map(([name, items]) => {
					const now = BbDevice.partHealth(BbDevice.slots(shape()).find((slot) => !isPort(slot.type) && itemsOf(slot).items.some(({itemid}) => itemid === items[0].itemid)), items);
					return el('tr', {}, el('td', {}, name), el('td', {}, now ? mark(now, now === 'ok' ? 'Normal' : 'Com problema') : el('span', {class: 'bb-muted'}, '–')),
						el('td', {}, el('div', {class: 'bb-device-reads'}, items.filter(({value}) => value !== null).map((item) => el('span', {}, item.reading && el('span', {class: 'bb-muted'}, item.reading + ' '), item.value + old(item.age))))));
				}), 'Este host não tem itens de fonte nem de ventilador no Zabbix.');
			};
			const sumUp = () => {
				const found = listed(), up = found.filter(([, port]) => isUp(port)), list = data.alerts;
				const pieces = (kind, title) => {
					const all = BbDevice.slots(shape()).filter(({type}) => type === kind).map((slot) => BbDevice.partHealth(slot, itemsOf(slot).items)).filter(Boolean), bad = all.filter((one) => one !== 'ok').length;
					return [title, all.length ? `${all.length - bad} de ${all.length}` : 'Sem dado', all.length ? bad ? 'down' : 'ok' : null, 'parts'];
				};
				const has = (kind) => BbDevice.slots(shape()).some(({type}) => type === kind), energy = ENERGY.some(has);
				const parts = [has('power') && pieces('power', 'Fontes normais'), has('fan') && pieces('fan', 'Ventiladores normais')].filter(Boolean);
				const vitals = BbDevice.vitals(data.parts).map((one) => ({...one, to: energy ? 'parts' : 'health', key: one.level}));
				// CPU, memória e temperatura vêm primeiro. Fonte e ventilador só sobem até aqui com problema, ou quando faltam esses dados.
				const full = vitals.length > 2 || energy;
				const cells = [...vitals, ...full ? [] : [{title: 'Portas no ar', value: found.length ? `${up.length} de ${found.length}` : 'Sem dado', key: up.length ? 'ok' : null, to: 'up'}],
					...parts.filter(([,, key]) => !full || key === 'down').map(([title, value, key, to]) => ({title, value, key, to})),
					{title: 'Alertas', value: String(list.length), key: list.length ? 'down' : null, to: 'alerts'}];
				return cells.map(({title, value, key, to, note, share}) => el('button', {type: 'button', onclick: () => { tab = to; pick(null); }},
					el('span', {class: 'bb-muted'}, title), el('strong', {}, key && el('i', {style: 'background:' + STATES[key].color}), value, note && el('small', {class: 'bb-muted'}, note)),
					share !== undefined && el('div', {class: 'bb-device-gauge'}, el('i', {style: `width:${Math.max(1, Math.min(100, share))}%;background:${STATES[key || 'unknown'].color}`}))));
			};
			const summary = () => {
				const found = listed(), up = found.filter(([, port]) => isUp(port)), sensors = data.parts.filter(({kind}) => kind === 'health'), nets = vlans();
				const cells = data.parts.filter(({kind, twin}) => ENERGY.includes(kind) && !twin), power = BbDevice.slots(shape()).some(({type}) => ENERGY.includes(type));
				const options = {view: 'Equipamento', ...!power && {up: `No ar (${up.length})`, all: `Todas as portas (${found.length})`}, ...nets.length && {vlans: `VLANs (${nets.length})`}, parts: power ? `Leituras (${cells.length})` : shape().plug ? 'Placas, fontes e ventilação' : 'Fontes e ventiladores', ...sensors.length && {health: `Sensores (${sensors.length})`}, alerts: `Alertas (${data.alerts.length})`};
				if (!options[tab]) tab = 'view';
				const focus = tabs.contains(document.activeElement);
				tabs.replaceChildren(BbUi.choices({kind: 'line', label: 'Informações', value: tab, options, onchange: (value) => { tab = value; pick(null); }}));
				if (focus) tabs.querySelector('[aria-checked=true]')?.focus({preventScroll: true});
				return tab === 'view' ? [] : [
					['up', 'all'].includes(tab) && !found.length ? el('p', {class: 'bb-muted'}, 'Nenhuma porta deste modelo nos itens do Zabbix.')
						: tab === 'up' ? portTable(up) : tab === 'all' ? portTable(found) : tab === 'vlans' ? vlanTable(nets) : tab === 'parts' ? power ? cells.length ? table(cells) : el('p', {class: 'bb-muted'}, 'O Zabbix não tem itens deste equipamento.') : partTable() : tab === 'health' ? table(sensors)
						: [alertTable(), resolvedTable()],
					['up', 'all', 'parts'].includes(tab) && shape().note && el('p', {class: 'bb-muted'}, shape().note)
				];
			};
			const modelForm = () => [
				el('div', {class: 'bb-device-head'}, el('strong', {}, 'Qual é este equipamento?'), el('span', {class: 'bb-muted'}, 'O Zabbix não informa um modelo com desenho 3D.' + (edit ? ' A escolha fica guardada para todos.' : ' A escolha vale só agora.'))),
				el('div', {class: 'bb-device-models'}, Object.entries(MODELS).map(([value, one]) => button(one.label, () => setModel(value, true), ''))),
				data.alerts.length > 0 && [el('h5', {}, 'Alertas'), alertTable()],
				data.parts.length > 0 && [el('h5', {}, 'O que o Zabbix tem deste host'), table(data.parts)]
			].flat(2).filter(Boolean);

			const draw = () => {
				if (closed || !data) return;
				if (place) drawHosts();
				const focus = info.contains(document.activeElement), scroll = info.scrollTop, key = focus && document.activeElement.dataset.key;
				time.textContent = 'Atualizado às ' + data.time;
				sums.hidden = tabs.hidden = !model;
				if (!model) {
					faces.hidden = stage.hidden = true;
					info.hidden = false;
					info.replaceChildren(...modelForm());
					extra.replaceChildren(time);
					return;
				}
				const all = units();
				if (!all.includes(unit)) unit = all[0] ?? 0;
				const slot = chosen && BbDevice.slots(shape()).find(({id}) => id === chosen), vlan = chosen && vlans().find(({id}) => id === chosen);
				// As abas ficam também com uma peça aberta: assim a janela não muda de altura.
				const page = summary();
				// A primeira aba é só o desenho; a peça clicada abre uma faixa embaixo dele. Nas outras, a lista usa a janela toda.
				faces.hidden = stage.hidden = tab !== 'view';
				info.hidden = tab === 'view' && !slot;
				const nodes = (vlan ? portInfo({vlan: true}, vlan.port) : !slot ? page : isPort(slot.type) ? portInfo(slot, ports().get(slot.id)) : partInfo(slot)).flat(3).filter(Boolean);
				sums.replaceChildren(...sumUp());
				info.replaceChildren(...nodes);
				info.scrollTop = scroll;
				if (focus) (key && info.querySelector(`[data-key="${key}"]`) || info.querySelector('button') || node).focus({preventScroll: true});
				const select = el('select', {}, Object.entries(MODELS).map(([value, one]) => el('option', {value, selected: value === model}, one.label)));
				select.addEventListener('change', () => setModel(select.value, true));
				if (!this.root.querySelector('.bb-menu-pop')) extra.replaceChildren(...[edit && !known ? BbUi.menu(select, {label: 'Modelo do equipamento'}) : el('span', {class: 'bb-muted'}, MODELS[model].label),
					all.length > 1 && BbUi.choices({kind: 'segments', label: 'Equipamento da pilha', value: String(unit), options: Object.fromEntries(all.map((one) => [one, 'Unidade ' + one])), onchange: (value) => { unit = +value; pick(null); }}), time].filter(Boolean));
				if (!view?.ready || view.name !== model) return;
				if (view.model.sign !== shape().sign) view.refit(shape());
				view.supply(new Set(BbDevice.slots(shape()).filter((one) => one.type === 'power' && (picked(one) || BbDevice.supplyOf(itemsOf(one).items)) === 'dc').map(({id}) => id)));
				view.paint(states(), chosen, traffic());
			};
			const pick = (id) => {
				chosen = id;
				info.scrollTop = 0;
				draw();
				if (tab === 'alerts' && data && !data.history) load();
			};

			const show = () => {
				view?.close();
				hint.hidden = true;
				if (!model) return;
				state.hidden = legend.hidden = false;
				state.textContent = 'Carregando o 3D…';
				// As placas vêm do Zabbix: sem os dados ainda não há o que montar.
				if (MODELS[model].plug && !data) { view = null; return; }
				const mine = view = new BbDevice.View(box, shape(), model, this.config.device, {pick, blink: () => this.anim.enabled, hover: (id, e) => {
					const slot = id && BbDevice.slots(shape()).find((one) => one.id === id), port = slot && data ? ports().get(id) : null;
					hint.hidden = !slot;
					if (!slot) return;
					const area = stage.getBoundingClientRect();
					hint.textContent = [titleOf(slot, port), port && note(port), port && (port.state === 'down' ? 'Sem link' : STATES[port.state].label)].filter(Boolean).join(' · ');
					hint.style.left = Math.max(4, Math.min(e.clientX - area.left + 12, area.width - hint.offsetWidth - 4)) + 'px';
					hint.style.top = Math.max(4, Math.min(e.clientY - area.top + 16, area.height - hint.offsetHeight - 4)) + 'px';
				}});
				mine.load((part) => { if (view === mine) state.textContent = `Carregando o 3D… ${Math.round(part * 100)}%`; }).then(() => {
					if (view !== mine || closed) return;
					mine.ready = true;
					state.hidden = true;
					if (side === 'back') mine.face('back', false);
					draw();
				}).catch(() => {
					if (view !== mine || closed) return;
					// Sem placa de vídeo ou sem o arquivo: as listas continuam servindo.
					state.textContent = 'Não foi possível abrir o 3D neste navegador. Os dados estão nas outras abas.';
					legend.hidden = true;
				});
			};
			const setModel = (value, save) => {
				model = value;
				chosen = null;
				unit = null;
				side = 'front';
				faces.set?.('front');
				draw();
				show();
				if (!save || !edit) return;
				this.edit('save_device', {hostid: String(hostid), model: value}).then(() => { this.devices[hostid] = value; }).catch((e) => this.message(e.message, true));
			};
			// Veio do outro lado da ligação: já abre com a porta escolhida.
			const reach = () => {
				if (!goal || !model) return false;
				const slots = BbDevice.slots(shape()), before = unit;
				for (const one of units()) {
					unit = one;
					const [id] = [...ports()].find(([, port]) => samePort(port, goal)) || [];
					if (!id) continue;
					goal = null;
					chosen = id;
					tab = 'view';
					side = slots.find((slot) => slot.id === id)?.side || 'front';
					faces.set(side);
					if (view?.ready) view.face(side);
					return true;
				}
				goal = null;
				unit = before;
				return false;
			};
			const load = async () => {
				try {
					// O histórico só é pedido com a aba aberta, para não pesar no servidor.
					const fresh = await this.readDevice(hostid, tab === 'alerts' ? {history: 1} : {});
					if (closed) return;
					fresh.history ??= data?.history;
					const first = !data;
					data = fresh;
					// O que o Zabbix informa vale mais do que uma escolha antiga.
					if (first) {
						known = BbDevice.guess(data);
						const found = known || (data.model in MODELS ? data.model : null);
						if (found && found !== model) { setModel(found, found !== data.model); reach() && draw(); return; }
						if (model && !view) show();
					}
					reach();
					draw();
				}
				catch (e) {
					if (closed) return;
					if (data) time.textContent = 'Sem atualização';
					else info.replaceChildren(el('p', {class: 'bb-error'}, e.message));
				}
			};
			const timer = setInterval(() => document.hidden || load(), REFRESH);
			faces.hidden = stage.hidden = !model;
			sums.hidden = tabs.hidden = true;
			info.append(el('p', {class: 'bb-muted'}, 'Carregando…'));
			this.root.append(back);
			node.focus();
			show();
			load();
			this.readWires(hostid).then(() => { if (!closed && data) draw(); });
		}

		/* Quem está ligado em cada porta, lido do LLDP. Muda pouco: vale por alguns minutos. */
		readWires(hostid) {
			const key = String(hostid), saved = this.wires.get(key);
			if (saved && Date.now() - saved.time < WIRES_AGE) return saved.wait;
			const next = {time: Date.now(), list: saved?.list || []};
			next.wait = this.request('bbmap.links', {hostid}).then(({links}) => { next.list = links || []; }, () => { next.time = 0; });
			this.wires.set(key, next);
			return next.wait;
		}

		/* Vizinhos de todos os hosts das rotas, num pedido só, para conferir as portas escolhidas no mapa. */
		async readRoutes() {
			if (Date.now() - this.routesRead < WIRES_AGE) return;
			const ids = [...new Set(this.lines.flatMap(({links}) => links.flatMap((link) => link.a?.hostid && link.b?.hostid ? [link.a.hostid, link.b.hostid] : [])).map(String))].slice(0, 200);
			if (!ids.length) return;
			const time = this.routesRead = Date.now();
			let wires;
			try { ({wires} = await this.request('bbmap.links', Object.fromEntries(ids.map((id, i) => [`hostids[${i}]`, id])))); }
			catch (e) { return; }
			for (const [id, list] of Object.entries(wires || {})) this.wires.set(id, {time, list, wait: Promise.resolve()});
			if (this.mode !== 'view') return;
			this.renderTree();
			if (this.selected && this.wrongWires(this.objects.get(this.selected)).length) this.showDetails(this.selected);
		}

		/* Portas da rota que, pelo LLDP, estão ligadas em outro lugar. Na dúvida, não avisa. */
		wrongWires(object) {
			if (object?.type !== LINE) return [];
			return object.links.flatMap((link, index) => {
				if (!link.a?.hostid || !link.b?.hostid) return [];
				const now = this.status[object.objectid]?.links?.[index], port = (side) => ({port: link[side].port, label: now?.[side]?.label});
				const sides = [['a', 'b'], ['b', 'a']].map(([side, other]) => {
					const found = (this.wires.get(String(link[side].hostid))?.list || []).filter((one) => one.age < DAY && samePort(port(side), one.port));
					const there = found.filter(({hosts}) => hosts.some(({hostid}) => String(hostid) === String(link[other].hostid)));
					return {side, port: port(side), found, right: there.some(({peer}) => samePort(port(other), peer)),
						// O vizinho que não está no Zabbix pode ser o mesmo equipamento com outro nome.
						wrong: found.length > 0 && (there.length ? there.every(({peer}) => otherPort(port(other), peer)) : found.every(({hosts}) => hosts.length))};
				});
				return sides.some(({right}) => right) ? [] : sides.filter(({wrong}) => wrong).map((one) => ({...one, index, end: link[one.side]}));
			});
		}

		wrongCard(wrong) {
			return el('div', {class: 'bb-route-alerts bb-wrong'}, el('div', {class: 'bb-tip-title'}, 'Portas diferentes da ligação real'),
				wrong.map(({side, end, port, found: [one]}) => {
					const host = one.hosts.find((host) => this.placeOf(host.hostid)) || one.hosts[0];
					return el('p', {}, el('span', {class: 'bb-muted'}, `Lado ${side.toUpperCase()}: `), `${end.host_name}, ${portName(end, port)}, está ligada em `,
						button(host.name, () => this.openDevice(host.hostid, host.name, null, one.peer), 'btn-link'), one.peer && `, ${one.peer}`, '.');
				}),
				el('p', {class: 'bb-muted'}, 'Informação do LLDP. ' + (this.config.can_edit ? 'Se a ligação estiver certa, troque as portas em Editar.' : 'Avise quem edita o mapa.')));
		}

		wireRow(hostid, port, go) {
			const found = (this.wires.get(String(hostid))?.list || []).filter((one) => samePort(port, one.port));
			return found.length > 0 && el('div', {class: 'bb-device-uses bb-wire'}, el('span', {class: 'bb-muted'}, port.state === 'down' ? 'Estava ligada em' : 'Ligada em'), found.map((one) => {
				// O mesmo equipamento pode estar cadastrado duas vezes: vale o que está no mapa.
				const host = one.hosts.find((host) => this.placeOf(host.hostid)) || one.hosts[0];
				const more = [!one.own && 'informado pelo outro lado', one.age > 7200 && 'visto há ' + span(one.age)].filter(Boolean).join(' · ');
				return el('span', {}, host ? el('button', {type: 'button', class: 'btn-link', title: 'Ir para a porta do outro lado', onclick: () => go(host, one.peer)}, host.name) : el('strong', {}, one.name), one.peer && one.peer !== one.name && el('span', {}, one.peer), more && el('small', {class: 'bb-muted'}, more));
			}));
		}

		/* O enlace desenhado: lado A ligado ao lado B, e os valores dos dois frente a frente. */
		linkCard(object, pair) {
			const states = pair.map(({now}) => STATES[now?.state] ? now.state : 'unknown'), state = ['down', 'high', 'unknown', 'ok'].find((name) => states.includes(name));
			const who = ({end, now, side}, i) => {
				const note = now?.label ? portLabel(now.label).match(/\(([\s\S]+)\)$/)?.[1].trim() : '';
				return el('div', {}, el('small', {class: 'bb-muted'}, 'Lado ' + side.toUpperCase() + ' · ' + STATES[states[i]].label),
					end.keep !== undefined ? el('div', {class: 'bb-muted'}, 'Host sem acesso para o seu usuário.') : [this.hostLink(end.hostid, end.host_name), el('div', {}, portName(end, now)), note && el('div', {class: 'bb-muted'}, note)].filter(Boolean));
			};
			const row = (name, cell, cls = '') => {
				const cells = pair.map(cell);
				return cells.some(Boolean) && el('tr', {}, el('td', {}, cells[0] || el('span', {class: 'bb-muted'}, '–')), el('th', {scope: 'row', class: cls}, name), el('td', {}, cells[1] || el('span', {class: 'bb-muted'}, '–')));
			};
			const use = ({now}) => now?.util !== undefined && el('div', {class: 'bb-link-use'}, now.util.toLocaleString('pt-BR') + '%',
				el('div', {class: 'bb-tip-bar'}, el('i', {style: `width:${Math.min(100, Math.max(1, now.util))}%;background:${STATES[now.util >= 80 ? 'high' : 'ok'].color}`})));
			const light = ({end, now}) => now?.rx && el('div', {}, now.rx, now.rx_loss !== undefined && el('small', {class: 'bb-loss', title: `Normal: ${end.ref.rx} dBm`}, `${now.rx_loss.toLocaleString('pt-BR')} dB abaixo do normal`));
			const hoped = ({now, index, side}) => {
				const value = this.expected(object, index, side), rx = Optic.read(now?.rx);
				if (value === null) return null;
				return el('div', {}, `${oneDecimal(value)} dBm`, rx !== null && value - rx >= Optic.WARN && el('small', {class: 'bb-loss'}, `${oneDecimal(value - rx)} dB abaixo do esperado`));
			};
			const charts = ({now}) => {
				const links = [['Tráfego', ['in', 'out']], ['Potência', ['rx', 'tx']]].map(([name, roles]) => [name, roles.map((role) => now?.itemids?.[role]).filter(Boolean)]).filter(([, ids]) => ids.length);
				return links.length > 0 && el('div', {class: 'bb-link-charts'}, links.map(([name, ids]) => el('a', {href: 'history.php?action=batchgraph&graphtype=0&' + ids.map((id) => `itemids[${id}]=${id}`).join('&'), target: '_blank'}, name)));
			};
			return el('div', {class: 'bb-link'},
				el('div', {class: 'bb-link-rail' + (state === 'down' ? ' bb-link-cut' : ''), style: '--rail:' + STATES[state].color},
					el('i', {style: 'background:' + STATES[states[0]].color}), el('span', {}, km(object.length_m)), el('i', {style: 'background:' + STATES[states[1]].color})),
				el('div', {class: 'bb-link-who'}, pair.map(who)),
				el('table', {}, el('tbody', {}, [
					row('↓ Download', ({now}) => now?.in, 'bb-flow-in'), row('↑ Upload', ({now}) => now?.out, 'bb-flow-out'), row('Uso', use), row('Velocidade', ({now}) => now?.speed),
					row('Potência RX', light), row('RX esperado', hoped), row('Potência TX', ({now}) => now?.tx), row('Gráficos', charts)
				])));
		}

		/* Cartão de uma ponta, em três partes: quem é, os números e os atalhos. Lado a lado, as partes ficam na mesma altura. */
		endCard(end, status, side = null, hoped = null) {
			const tag = side && el('small', {class: 'bb-end-side'}, 'Lado ' + side.toUpperCase());
			if (end.keep !== undefined) return el('div', {class: 'bb-card bb-end-card'}, el('div', {}, tag, el('div', {class: 'bb-muted'}, 'Host sem acesso para o seu usuário.')));
			const state = STATES[status?.state] || STATES.unknown;
			const note = status?.label ? portLabel(status.label).match(/\(([\s\S]+)\)$/)?.[1].trim() : '';
			const rows = [['↓ Download', status?.in], ['↑ Upload', status?.out], ['Potência RX', status?.rx], ['RX esperado', hoped !== null && `${oneDecimal(hoped)} dBm`], ['Potência TX', status?.tx]].filter(([, value]) => value);
			const graph = ['in', 'out'].map((role) => status?.itemids?.[role]).filter(Boolean);
			const optical = ['rx', 'tx'].map((role) => status?.itemids?.[role]).filter(Boolean);
			const chart = (ids) => 'history.php?action=batchgraph&graphtype=0&' + ids.map((id) => `itemids[${id}]=${id}`).join('&');
			return el('div', {class: 'bb-card bb-end-card'},
				el('div', {},
					el('div', {class: 'bb-end-top'}, tag, el('span', {class: 'bb-state'}, el('i', {style: 'background:' + state.color}), state.label)),
					this.hostLink(end.hostid, end.host_name),
					el('div', {class: 'bb-end-port'}, portName(end, status)),
					note && el('div', {class: 'bb-muted bb-port-note'}, note)),
				el('div', {class: 'bb-end-data'},
					rows.length > 0 && el('dl', {class: 'bb-end-rows'}, rows.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))),
					this.useBar(status),
					status?.rx_loss !== undefined && el('div', {class: 'bb-loss'}, `Sinal ${status.rx_loss.toLocaleString('pt-BR')} dB abaixo do normal (${end.ref.rx} dBm)`),
					// Na rota os alertas têm um bloco próprio.
					!side && this.alertLines(status?.problems || [])),
				(graph.length > 0 || optical.length > 0) && el('div', {class: 'bb-links'},
					graph.length > 0 && el('a', {href: chart(graph), target: '_blank'}, 'Gráfico de tráfego'),
					optical.length > 0 && el('a', {href: chart(optical), target: '_blank'}, 'Gráfico da potência'))
			);
		}

		useBar(end) {
			if (end?.util === undefined) return end?.speed ? el('div', {class: 'bb-muted bb-tip-use'}, 'Velocidade ' + end.speed) : null;
			return el('div', {class: 'bb-tip-use'},
				el('div', {class: 'bb-tip-bar'}, el('i', {style: `width:${Math.min(100, Math.max(1, end.util))}%;background:${end.util >= 80 ? STATES.high.color : STATES.ok.color}`})),
				el('span', {class: 'bb-muted'}, `${end.util.toLocaleString('pt-BR')}% de ${end.speed || '–'}`));
		}

		confirmButton(label, question, action) {
			let armed = false, timer;
			const node = button(label, async () => {
				if (!armed) {
					armed = true;
					node.textContent = question;
					timer = setTimeout(() => { armed = false; node.textContent = label; }, 4000);
					return;
				}
				clearTimeout(timer);
				node.disabled = true;
				try { await action(); }
				catch (e) { this.message(e.message, true); }
				armed = false;
				node.disabled = false;
				node.textContent = label;
			});
			return node;
		}

		/* ----- formulários ----- */

		layerSelect(value) {
			const select = el('select', {}, this.layers.map((layer) => el('option', {value: layer.layerid, selected: layer.layerid === value}, layer.name)),
				el('option', {value: 'new'}, 'Nova camada…'));
			const name = el('input', {type: 'text', placeholder: 'Nome da nova camada', maxLength: 255});
			const update = () => { name.hidden = select.value !== 'new'; };
			select.addEventListener('change', update);
			update();
			return {select, node: el('div', {}, BbUi.menu(select, {label: 'Camada'}), name), get: async () => {
				if (select.value !== 'new') return select.value;
				const {layerid} = await this.edit('save_layer', {name: name.value.trim() || 'Backbone'});
				this.layers.push({layerid, name: name.value.trim() || 'Backbone', visible: 1});
				select.prepend(el('option', {value: layerid}, name.value.trim() || 'Backbone'));
				select.value = layerid;
				update();
				this.open.add(layerid);
				return layerid;
			}, setName: (text) => { name.value = text; }};
		}

		field(label, node) { return el(node.matches('input, textarea') ? 'label' : 'div', {class: 'bb-field'}, el('span', {}, label), node); }

		layerForm(layer) {
			this.select(null);
			const name = el('input', {type: 'text', value: layer.name, maxLength: 255});
			const visible = el('input', {type: 'checkbox', class: 'bb-check bb-switch', checked: layer.visible == 1});
			const count = [...this.objects.values()].filter((o) => o.layerid === layer.layerid).length;
			const close = () => { this.mode = 'view'; this.panel.hidden = true; };
			this.enter('form', null, close, () => name.value !== layer.name || visible.checked !== (layer.visible == 1));
			this.showPanel('Camada', [
				this.field('Nome', name),
				el('label', {class: 'bb-inline'}, visible, 'Aparece ao abrir o mapa, para todos'),
				el('div', {class: 'bb-actions'},
					button('Salvar', async () => {
						try {
							await this.edit('save_layer', {layerid: layer.layerid, name: name.value, visible: visible.checked});
							close();
							await this.load();
						}
						catch (e) { this.message(e.message, true); }
					}, ''),
					button('Cancelar', close),
					this.confirmButton('Apagar camada', `Apagar com ${plural(count, 'item', 'itens')}?`, async () => {
						await this.edit('delete_layer', {layerid: layer.layerid});
						close();
						await this.load();
					}))
			], close);
		}

		/* Hosts de rotas que terminam até 300 m do ponto. Fica de fora quem já tem ponto em outro lugar. */
		hostsNear(at) {
			const found = new Map(), near = (point) => L.latLng(at).distanceTo(point) <= 300;
			for (const {type, geom, links} of this.objects.values()) {
				if (type !== LINE) continue;
				for (const [side, tip] of [['a', geom[0][0]], ['b', geom[geom.length - 1].slice(-1)[0]]]) {
					if (near(tip)) for (const link of links) if (link[side]?.host_name) found.set(link[side].hostid, link[side].host_name);
				}
			}
			for (const object of this.objects.values()) {
				if (object.type === POINT && !near(object.geom)) for (const {hostid} of this.hostsOf(object)) found.delete(hostid);
			}
			return [...found].map(([hostid, host_name]) => ({hostid, host_name}));
		}

		/* Equipamentos do ponto: um por linha. "rows" é a própria lista, mudada aqui e lida ao salvar. */
		hostsEditor(object, rows) {
			const box = el('div', {class: 'bb-hosts'}), has = (hostid, but) => rows.some((row) => row !== but && row.a?.hostid === hostid), racks = this.racksOf(object);
			const rackMenu = (row) => {
				const select = el('select', {}, racks.map(({id, name}) => el('option', {value: id, selected: id === (row.r || '')}, name)));
				select.addEventListener('change', () => { row.r = select.value; });
				return el('div', {class: 'bb-hosts-u'}, el('span', {}, 'Rack'), BbUi.menu(select, {label: 'Rack do equipamento'}));
			};
			const draw = () => {
				if (!rows.length) rows.push({});
				const full = rows.every(({a}) => a) && rows.length < 60, near = full || rows.length === 1 ? this.hostsNear(object.geom).filter(({hostid}) => !has(hostid)).slice(0, 5) : [];
				box.replaceChildren(...rows.map((row, i) => el('div', {}, this.endPicker(row, 'a', false, () => {
					if (row.a && has(row.a.hostid, row)) {
						this.message(`${row.a.host_name} já está neste local.`, true);
						delete row.a;
					}
					else if (!row.a && rows.length > 1) rows.splice(rows.indexOf(row), 1);
					draw();
				}, true, rows.length > 1 ? `Equipamento ${i + 1}` : 'Equipamento deste local'),
					row.a && el('label', {class: 'bb-hosts-u'}, 'Posição no rack (U)', el('input', {type: 'text', inputMode: 'numeric', maxLength: 2, value: row.u || '', placeholder: row.out ? 'Fora do rack' : 'Opcional', oninput: (e) => { row.u = e.target.value; }})),
					row.a && racks.length > 1 && rackMenu(row),
					!row.a && rows.length > 1 && button('Cancelar', () => { rows.splice(rows.indexOf(row), 1); draw(); }, 'btn-link'))),
				...[full && button('+ Outro equipamento', () => { rows.push({}); draw(); box.querySelector('.bb-end input')?.focus(); }, 'btn-link'),
					near.length > 0 && el('div', {class: 'bb-hosts-near'}, el('span', {class: 'bb-muted'}, 'Das rotas que terminam aqui:'),
						near.map((host) => button('+ ' + host.host_name, () => {
							const empty = rows.find(({a}) => !a);
							if (empty) empty.a = host; else rows.push({a: host});
							draw();
						}, 'btn-link')))].filter(Boolean));
			};
			draw();
			return box;
		}

		objectForm(object, replaced = []) {
			this.dismissFocus(false);
			this.setBar();
			const names = {[LINE]: 'rota', [POINT]: 'local', [AREA]: 'área'};
			const layer = this.layerSelect(object.layerid || this.lastLayer || this.layers[0]?.layerid);
			const name = el('input', {type: 'text', value: object.name, maxLength: 255});
			const grp = el('input', {type: 'text', value: object.grp, maxLength: 255});
			const descr = el('textarea', {value: object.descr, rows: 3, maxLength: 4000});
			const color = BbUi.palette({label: 'Cor do desenho', value: object.color, colors: {'#2774a4': 'Azul', '#00a3a3': 'Turquesa', '#7e57c2': 'Roxo', '#c2185b': 'Magenta', '#8d5a2b': 'Marrom', '#37474f': 'Grafite'}});
			const width = el('input', {type: 'range', min: 1, max: 12, value: object.width});
			const pair = (...nodes) => el('div', {class: 'bb-pair'}, nodes);
			const content = [pair(this.field('Nome', name), this.field('Camada', layer.node))];
			const fiber = el('input', {type: 'text', inputMode: 'decimal', value: object.info?.fiber_m ? inKm(object.info.fiber_m) : '', placeholder: 'Ex.: 68,2'});
			let host = null, kind = null;

			if (object.type === LINE) {
				this.lengthLabel = el('span', {}, km(lengthOf(object.geom)));
				content.push(pair(this.field('Pasta', grp), el('div', {}, this.field('Comprimento da fibra em km (opcional)', fiber),
					el('p', {class: 'bb-muted bb-hint'}, 'Desenho no mapa: ', this.lengthLabel, '. Com a fibra medida no OTDR, a sobra de cabo entra na conta do rompimento.'))));
				content.push(el('h5', {}, 'Portas vinculadas'), this.linkEditor(object.links));
			}
			else if (object.type === POINT) {
				host = this.hostsOf(object).map((one) => ({a: {hostid: one.hostid, host_name: one.host_name || 'Host sem acesso'}, u: one.u ? String(one.u) : '', out: one.u === 0, r: this.rackOf(object, one.r)}));
				kind = object.info?.place || (object.objectid ? this.kindOf(object) : 'pop');
				content.push(host.some(({a}) => a.host_name === object.name) && el('p', {class: 'bb-muted bb-hint'}, 'Este local ainda tem o nome do equipamento. Escreva o nome do lugar, por exemplo "POP Centro".'),
					this.field('Tipo do local', BbUi.choices({kind: 'segments', label: 'Tipo do local', value: kind, options: PLACES, onchange: (value) => { kind = value; }})),
					this.field('Pasta', grp), this.hostsEditor(object, host));
			}
			else content.push(this.field('Pasta', grp));
			content.push(el('h5', {}, 'Aparência'), pair(this.field('Cor do desenho', color), object.type !== POINT && this.field('Espessura', width)));
			content.push(this.field('Observações', descr));

			const close = () => {
				this.stopGeometry();
				this.lengthLabel = null;
				this.preview?.remove();
				this.mode = 'view';
				this.panel.hidden = true;
				this.panel.replaceChildren();
				this.drawAll();
			};
			const cancel = () => { close(); this.select(object.objectid || null); };
			// Rota nova ou juntada ainda não existe em lugar nenhum: sempre conta como não salva.
			const values = () => JSON.stringify([object.geom, object.links.filter((link) => link.a || link.b), host?.filter(({a}) => a).map(({a, u, r}) => [a.hostid, u || '', r || '']), kind, name.value, grp.value, descr.value, color.value, width.value, layer.select.value, fiber.value]);
			const before = values();
			this.enter('form', null, cancel, () => !object.objectid || values() !== before);
			const save = button('Salvar', async () => {
				if (!name.value.trim()) { name.focus(); this.message('Dê um nome.', true); return; }
				const incomplete = object.links.flatMap((link) => [link.a, link.b]).find((end) => end && end.keep === undefined && !end.keys);
				if (incomplete) { this.message(`Escolha a porta de ${incomplete.host_name}, ou remova esse host.`, true); return; }
				const fiberKm = fiber.value.trim() ? decimal(fiber.value) : null;
				if (fiber.value.trim() && !(fiberKm > 0)) { fiber.focus(); this.message('Escreva o comprimento da fibra em km, por exemplo 68,2.', true); return; }
				if (object.links.some((link) => [link.a, link.b].some((end) => end?.ref && !Number.isFinite(end.ref.rx)))) { this.message('Escreva a potência normal em dBm, por exemplo -18,5, ou desligue o aviso.', true); return; }
				const racks = this.racksOf(object), racked = (host || []).filter(({a, u}) => a && u?.trim()), rack = {}, used = new Set();
				for (const {a, u, r = ''} of racked) {
					const at = Number(u), tall = racks.find(({id}) => id === r).size;
					if (!Number.isInteger(at) || at < 1 || at > tall) { this.message(`A posição de ${a.host_name} vai de 1 a ${tall}, que é o tamanho do rack.`, true); return; }
					if (used.has(r + ':' + at)) { this.message(`O U ${at} está em dois equipamentos.`, true); return; }
					const held = object.info?.pieces?.find((piece) => this.rackOf(object, piece.rack) === r && at >= piece.u && at < piece.u + piece.size);
					if (held) { this.message(`O U ${at} está com ${held.name || BbDevice.PIECES[held.type].name}. Mude em Organizar, no rack.`, true); return; }
					rack[a.hostid] = at;
					used.add(r + ':' + at);
				}
				// Quem foi tirado em Organizar continua fora do rack.
				for (const {a, u, out} of host || []) if (a && out && !u?.trim()) rack[a.hostid] = 0;
				save.disabled = true;
				const {leave} = this, [hostid = null, ...others] = (host || []).map(({a}) => a?.hostid).filter(Boolean);
				this.leave = null;
				try {
					const data = {...object, info: object.type === POINT ? {hosts: others, rack, place: kind, ...racks.length > 1 && {spot: Object.fromEntries(host.filter(({a, r}) => a && r).map(({a, r}) => [a.hostid, r]))}} : object.type === LINE ? {fiber_m: fiberKm && Math.round(fiberKm * 1000)} : {}, name: name.value, grp: grp.value, descr: descr.value, color: color.value, width: +width.value,
						hostid, links: object.links.filter((link) => link.a || link.b), layerid: await layer.get()};
					const result = await this.edit(replaced.length ? 'replace_objects' : 'save_objects', {objects: [data], objectids: replaced});
					this.lastLayer = data.layerid;
					close();
					await this.load();
					this.select(result.objectids[0]);
					this.message('Salvo.');
				}
				catch (e) { this.leave = leave; this.message(e.message, true); }
				save.disabled = false;
			}, '');
			const fold = button('Ver o mapa', () => {
				const folded = this.panel.classList.toggle('bb-folded');
				fold.textContent = folded ? 'Voltar ao formulário' : 'Ver o mapa';
				fold.setAttribute('aria-expanded', String(!folded));
			}, 'btn-link');
			fold.title = 'Recolhe o formulário para ajustar o traçado. O que você preencheu fica guardado.';
			fold.setAttribute('aria-expanded', 'true');
			this.showPanel((object.objectid ? 'Editar ' : 'Nova ').replace('Nova ', object.type === POINT ? 'Novo ' : 'Nova ') + names[object.type],
				[el('div', {class: 'bb-form'}, content.filter(Boolean)), el('div', {class: 'bb-actions'}, save, button('Cancelar', cancel))], cancel, fold);
			this.panel.classList.add('bb-edit');
			this.panel.classList.toggle('bb-edit-route', object.type === LINE);
			this.startGeometry(object);
			this.clearPanel(object);
			if (!object.objectid) name.focus();
		}

		/* Afasta o mapa quando o formulário cobre o traçado, se ainda sobrar espaço útil ao lado dele. */
		clearPanel({type, geom}, far = false) {
			const bounds = L.latLngBounds(type === POINT ? [geom] : geom.flat()), size = this.map.getSize(), cover = this.panel.offsetWidth + 20;
			if (size.x - cover < 200 || !far && this.map.latLngToContainerPoint(bounds.getNorthEast()).x < size.x - cover) return;
			this.map.fitBounds(bounds, {paddingTopLeft: [60, 40], paddingBottomRight: [cover + 20, 50], maxZoom: far ? 14 : this.map.getZoom(), animate: false});
		}

		/* Cartões que recolhem para uma linha com o resumo. "add" cria um cartão e "all" recolhe ou abre todos. */
		foldList(list) {
			const folded = new Set(), cards = () => [...list.children].filter((card) => card.fold);
			const sync = () => {
				const open = cards().some(({key}) => !folded.has(key));
				all.textContent = open ? 'Recolher todos' : 'Abrir todos';
				all.hidden = cards().length < 2;
			};
			const all = button('', () => {
				const open = cards().some(({key}) => !folded.has(key));
				for (const card of cards()) card.fold(open);
				sync();
			}, 'btn-link');
			const add = (key, title, summary, ...children) => {
				const head = button('', () => { card.fold(!folded.has(key)); sync(); }, 'bb-fold');
				const card = el('div', {class: 'bb-card'}, head, ...children);
				card.key = key;
				card.fold = (close) => {
					close ? folded.add(key) : folded.delete(key);
					card.classList.toggle('bb-card-folded', close);
					head.setAttribute('aria-expanded', String(!close));
					head.title = close ? 'Abrir' : 'Recolher';
					head.replaceChildren(el('b', {}, (close ? '▸ ' : '▾ ') + title()), close ? el('span', {class: 'bb-muted'}, summary() || 'Ainda não preenchido') : '');
				};
				card.fold(folded.has(key));
				return card;
			};
			return {add, all, sync, folded};
		}

		endText(end) {
			return !end ? '' : end.keep !== undefined ? 'Host sem acesso' : [end.host_name, end.keys && portName(end)].filter(Boolean).join(' · ');
		}

		/* Pares de portas da rota. O que já está vinculado fica pronto para ajustar; um par novo só aparece se for pedido. */
		linkEditor(links) {
			const list = el('div'), folds = this.foldList(list);
			const filled = (link) => !!(link.a || link.b);
			const add = button('+ Outro par de portas', () => open({}, true), 'btn-link');
			add.title = 'Para uma rota que usa mais de uma porta em cada ponta';
			const open = (link, focus = false) => {
				if (!links.includes(link)) links.push(link);
				const drop = () => {
					links.splice(links.indexOf(link), 1);
					card.remove();
					if (!links.length) open({});
					sync();
				};
				const remove = button('', drop, 'btn-link');
				const change = () => {
					if (!filled(link) && links.length > 1) { drop(); return; }
					a.refresh();
					b.refresh();
					sync();
					suggest();
				};
				const a = this.endPicker(link, 'a', true, change), b = this.endPicker(link, 'b', true, change), tips = el('div', {role: 'status'});
				const suggest = this.linkTips(link, {a, b}, tips);
				const card = folds.add(link, () => 'Par de portas ' + (links.indexOf(link) + 1), () => ['a', 'b'].map((side) => this.endText(link[side])).filter(Boolean).join('  ↔  '),
					el('div', {}, el('div', {class: 'bb-sides'}, a, b), tips), remove);
				card.sync = () => {
					remove.textContent = filled(link) ? 'Remover vínculo' : 'Cancelar';
					remove.hidden = !filled(link) && links.length === 1;
				};
				list.append(card);
				if (focus) { a.querySelector('input').focus(); card.scrollIntoView({block: 'nearest'}); }
				sync();
			};
			const sync = () => {
				add.hidden = !links.every(filled);
				for (const card of list.children) { card.sync(); card.fold(folds.folded.has(card.key)); }
				folds.sync();
			};
			[...links].forEach((link) => open(link));
			if (!links.length) open({});
			return el('div', {}, el('div', {class: 'bb-fold-all'}, folds.all), list, add);
		}

		/* Pelo LLDP, a porta de um lado diz qual é a do outro: oferece o preenchimento, sem trocar nada sozinho. */
		linkTips(link, pickers, box) {
			const portOf = (side) => pickers[side].ports?.find(({port}) => port === link[side]?.port), wanted = {};
			let turn = 0;
			const use = (other, host, peer) => {
				wanted[other] = peer;
				pickers[other].set({hostid: host.hostid, host_name: host.name});
			};
			const suggest = async () => {
				const mine = ++turn, ends = ['a', 'b'].filter((side) => link[side]?.keys && portOf(side));
				await Promise.all(ends.map((side) => this.readWires(link[side].hostid)));
				if (mine !== turn) return;
				box.replaceChildren(...ends.flatMap((side) => {
					const other = side === 'a' ? 'b' : 'a', end = link[other], port = portOf(side);
					// Lado sem acesso, ou com as portas ainda carregando: espera.
					if (!port || link[side].keep !== undefined || end?.keep !== undefined || end?.keys && !portOf(other)) return [];
					const found = (this.wires.get(String(link[side].hostid))?.list || []).filter((one) => one.hosts.length && one.peer && one.age < DAY && samePort(port, one.port));
					const same = found.filter(({hosts}) => hosts.some(({hostid}) => String(hostid) === String(end?.hostid)));
					if (!found.length || end?.keys && same.length && !same.every(({peer}) => otherPort(portOf(other), peer))) return [];
					const one = same[0] || found[0], host = one.hosts.find(({hostid}) => String(hostid) === String(end?.hostid)) || one.hosts.find((host) => this.placeOf(host.hostid)) || one.hosts[0];
					return [el('div', {class: 'bb-link-tip'}, el('span', {}, `Pelo LLDP, o lado ${side.toUpperCase()} está ligado em `, el('b', {}, host.name), `, ${one.peer}.`),
						button(`${end?.keys ? 'Trocar o' : 'Usar no'} lado ${other.toUpperCase()}`, () => use(other, host, one.peer), ''))];
				}));
			};
			for (const side of ['a', 'b']) {
				pickers[side].onport = suggest;
				pickers[side].onports = () => {
					const peer = wanted[side], port = peer && pickers[side].ports.find((one) => samePort(one, peer));
					delete wanted[side];
					if (port) { pickers[side].choose(port); return; }
					if (peer) this.message(`A porta ${peer} não está entre as monitoradas deste host. Escolha na lista.`, true);
					suggest();
				};
			}
			return suggest;
		}

		/* Escolha de host e porta. Grava direto em link[side]. */
		endPicker(link, side, with_port = true, onchange = () => {}, with_light = true, heading = null) {
			const box = el('div', {class: 'bb-end'});
			const title = heading || with_port ? heading || 'Lado ' + side.toUpperCase() : 'Host deste ponto';

			const pickHost = (cancel = null) => {
				const results = el('div', {class: 'bb-results'});
				let timer, turn = 0;
				const find = async () => {
					const mine = ++turn;
					try {
						const {hosts} = await this.request('bbmap.ports', {search: input.value.trim()});
						if (mine !== turn) return;
						results.replaceChildren(...(hosts.length ? hosts.map((host) => button(host.name, () => {
							link[side] = {hostid: host.hostid, host_name: host.name, ...(host.place && {place: host.place})};
							draw();
							onchange();
						}, 'bb-result')) : [el('div', {class: 'bb-note'}, 'Nenhum host com esse nome.')]));
					}
					catch (e) { this.message(e.message, true); }
				};
				const input = el('input', {type: 'text', placeholder: 'Buscar host', 'aria-label': title + ': buscar host', onfocus: find,
					oninput: () => { clearTimeout(timer); timer = setTimeout(find, 250); }});
				box.replaceChildren(el('div', {class: 'bb-chosen'}, el('span', {class: 'bb-muted'}, title), cancel && button('Cancelar', cancel, 'btn-link')), input, results);
				if (cancel) input.focus();
			};

			const pickPort = async (end) => {
				const select = el('select', {}, el('option', {value: ''}, 'Carregando portas…'));
				const signal = el('div');
				box.append(BbUi.menu(select, {label: title + ': porta'}), signal);
				try {
					const {ports, optical} = await this.request('bbmap.ports', {hostid: end.hostid});
					const label = (port) => {
						const text = portLabel(port.label);
						return isIndex(port.port) || text.toLowerCase().includes(port.port.toLowerCase()) ? text : `${port.port} · ${text}`;
					};
					select.replaceChildren(el('option', {value: ''}, ports.length ? 'Escolha a porta' : 'Este host não tem portas monitoradas'),
						...ports.map((port, i) => el('option', {value: i, selected: port.port === end.port}, label(port))));
					if (end.keys && !ports.some((port) => port.port === end.port)) {
						select.prepend(el('option', {value: 'old', selected: true}, end.port + ' (não encontrada agora)'));
					}
					const drawSignal = () => {
						signal.replaceChildren();
						if (!end.keys || !with_light) return;
						if (!optical.length && !end.keys.rx && !end.keys.tx) {
							signal.append(el('p', {class: 'bb-muted'}, 'Este host não tem potência óptica (dBm) monitorada.'));
							return;
						}
						for (const [role, title] of [['rx', 'Potência RX'], ['tx', 'Potência TX']]) {
							const items = optical.filter((item) => item.role === role);
							const choice = el('select', {}, el('option', {value: ''}, 'Não mostrar'),
								...items.map((item) => el('option', {value: item.key, selected: item.key === end.keys[role]}, item.name)));
							if (end.keys[role] && !items.some((item) => item.key === end.keys[role])) {
								choice.append(el('option', {value: end.keys[role], selected: true}, 'Item atual (não encontrado agora)'));
							}
							choice.addEventListener('change', () => {
								if (choice.value) end.keys[role] = choice.value;
								else delete end.keys[role];
								if (role === 'rx') { delete end.ref; drawSignal(); }
							});
							signal.append(this.field(title, BbUi.menu(choice, {label: title})));
							if (role === 'rx' && end.keys.rx) signal.append(this.refField(end, items.find((item) => item.key === end.keys.rx)?.value ?? null));
						}
					};
					drawSignal();
					if (link[side] !== end) return;
					box.ports = ports;
					box.choose = (port) => {
						select.value = String(ports.indexOf(port));
						select.dispatchEvent(new Event('change', {bubbles: true}));
					};
					select.addEventListener('change', () => {
						if (select.value === 'old') return;
						const port = ports[select.value];
						delete end.ref;
						if (port) {
							end.port = port.port;
							end.keys = {...port.keys};
							if (!with_light) { delete end.keys.rx; delete end.keys.tx; }
						}
						else { delete end.port; delete end.keys; }
						drawSignal();
						box.onport?.(port);
					});
					box.onports?.();
				}
				catch (e) { this.message(e.message, true); }
			};

			const draw = () => {
				const end = link[side], other = link[side === 'a' ? 'b' : 'a'];
				box.ports = null;
				if (!end) {
					// O segundo lado é opcional: vira um botão, e só depois que o primeiro foi escolhido.
					if (with_port && other) box.replaceChildren(button(`+ Adicionar lado ${side.toUpperCase()}`, () => pickHost(draw), 'btn-link'));
					else if (with_port && side === 'b') box.replaceChildren();
					else pickHost();
					return;
				}
				box.replaceChildren(el('div', {class: 'bb-chosen'}, el('span', {class: 'bb-muted'}, title),
					button('Trocar', () => pickHost(draw), 'btn-link'),
					button('Remover', () => { delete link[side]; draw(); onchange(); }, 'btn-link')),
					el('b', {class: 'bb-host-name'}, end.keep !== undefined ? 'Host sem acesso (mantido)' : end.host_name));
				if (with_port && end.keep === undefined) pickPort(end);
			};
			box.refresh = () => { if (!link[side]) draw(); };
			box.set = (end) => { link[side] = end; draw(); onchange(); };
			draw();
			return box;
		}

		/* Aviso de sinal fraco: compara o RX com o normal desta rota. */
		refField(end, now) {
			const box = el('div', {class: 'bb-ref'});
			const draw = () => {
				const on = el('input', {type: 'checkbox', class: 'bb-check bb-switch', checked: !!end.ref, onchange: () => {
					if (on.checked) end.ref = {rx: now ?? NaN, drop: 3};
					else delete end.ref;
					draw();
				}});
				box.replaceChildren(el('label', {class: 'bb-inline'}, on, 'Avisar se o sinal piorar'));
				if (!end.ref) return;
				const rx = el('input', {type: 'text', inputMode: 'decimal', value: Number.isFinite(end.ref.rx) ? String(end.ref.rx).replace('.', ',') : '', 'aria-label': 'Potência RX normal, em dBm',
					oninput: () => { end.ref.rx = decimal(rx.value) ?? NaN; }});
				const drop = el('select', {}, [1, 2, 3, 4, 5, 6].concat([1, 2, 3, 4, 5, 6].includes(end.ref.drop) ? [] : [end.ref.drop])
					.map((n) => el('option', {value: n, selected: n === end.ref.drop}, `${n} dB`)));
				drop.addEventListener('change', () => { end.ref.drop = +drop.value; });
				box.append(el('div', {class: 'bb-ref-values'}, this.field('RX normal (dBm)', rx), this.field('Avisar se cair', BbUi.menu(drop, {label: 'Avisar se cair'}))));
				if (now !== null) box.append(el('p', {class: 'bb-muted bb-hint'}, `Agora: ${now.toFixed(1)} dBm`));
			};
			draw();
			return box;
		}

		/* ----- rompimento ----- */

		get lines() {
			return [...this.shapes.keys()].map((id) => this.objects.get(id)).filter((object) => object.type === LINE)
				.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', {numeric: true}));
		}

		/* Ponto cadastrado mais perto de uma coordenada, até "limit" metros. */
		nearestPoint(at, limit) {
			let best = null;
			for (const object of this.objects.values()) {
				if (object.type !== POINT) continue;
				const far = L.latLng(at).distanceTo(object.geom);
				if (far <= limit && (!best || far < best.far)) best = {object, far};
			}
			return best;
		}

		endNames(object) {
			const first = object.geom[0][0], last = object.geom[object.geom.length - 1].slice(-1)[0];
			const near = (at) => this.nearestPoint(at, 1000)?.object.name;
			return {start: `Início do desenho${near(first) ? ` · ${near(first)}` : ''}`, end: `Fim do desenho${near(last) ? ` · ${near(last)}` : ''}`};
		}

		placeLinks(point) {
			const text = point.map((n) => n.toFixed(6)).join(', ');
			return el('div', {class: 'bb-links'},
				el('a', {href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point.join(',')), target: '_blank', rel: 'noopener noreferrer'}, 'Abrir no Google Maps'),
				button('Copiar coordenadas', async () => {
					try { await navigator.clipboard.writeText(text); }
					catch (e) {
						// Sem HTTPS o navegador não libera a área de transferência moderna.
						const area = el('textarea', {value: text});
						document.body.append(area);
						area.select();
						document.execCommand('copy');
						area.remove();
					}
					this.message('Copiado: ' + text);
				}, 'btn-link'));
		}

		faultMarker(point, title) {
			return L.marker(point, {title, icon: L.divIcon({className: 'bb-fault', iconSize: [26, 26], html: '<i></i>'}), zIndexOffset: 1000});
		}

		drawFault(object) {
			const {fault} = object.info;
			this.faultMarker(fault.point, `Rompimento: ${object.name}, a ${km(fault.dist_m)}`)
				.on('click', () => { if (this.mode === 'view') { this.clickedObject = true; this.select(object.objectid); } }).addTo(this.faults);
		}

		faultCard(object) {
			const {fault} = object.info;
			const near = this.nearestPoint(fault.point, 5000);
			return el('div', {class: 'bb-card bb-fault-card'}, el('b', {}, 'Rompimento marcado'),
				el('div', {}, `${km(fault.dist_m)} de fibra desde ${this.endNames(object)[fault.from].replace(/^\S+ do/, (text) => (/^I/.test(text) ? 'o início do' : 'o fim do'))}`),
				near && el('div', {class: 'bb-muted'}, `A ${km(near.far)} de ${near.object.name}, em linha reta`),
				el('div', {class: 'bb-muted'}, moment(fault.time) + (fault.user ? ' · ' + fault.user : '')),
				this.placeLinks(fault.point),
				this.config.can_edit && this.confirmButton('Remover marca', 'Remover mesmo?', async () => {
					await this.edit('save_info', {objectid: object.objectid, info: {fault: null}});
					await this.load();
				}));
		}

		faultForm(id = null) {
			const {lines} = this;
			if (!lines.length) { this.message('Não há rotas nas camadas marcadas.', true); return; }
			this.dismissFocus(false);
			id ??= this.selected;
			let object = this.objects.get(id)?.type === LINE ? this.objects.get(id) : lines[0];
			this.select(null);
			this.preview = L.layerGroup().addTo(this.map);
			const route = el('select', {}, lines.map((line) => el('option', {value: line.objectid, selected: line === object}, line.name)));
			const from = el('div'), result = el('div', {class: 'bb-result-box', 'aria-live': 'polite'});
			const dist = el('input', {type: 'text', inputMode: 'decimal', placeholder: 'Ex.: 23,4'});
			const fiber = el('input', {type: 'text', inputMode: 'decimal'});
			const note = el('p', {class: 'bb-muted bb-hint'});
			let side = 'start', found = null;
			const mark = button('Marcar para todos', () => this.saving(async () => {
				await this.edit('save_info', {objectid: object.objectid, info: {fault: {dist_m: found.meters, from: side, point: found.point}}});
				close();
				await this.load();
				this.select(object.objectid);
				this.message('Rompimento marcado.');
			}), '');
			const draw = (move = false) => {
				this.preview.clearLayers();
				found = null;
				const trace = lengthOf(object.geom), meters = decimal(dist.value), total = decimal(fiber.value);
				const real = total > 0 ? total * 1000 : trace, extra = (real / trace - 1) * 100;
				note.textContent = `Desenho no mapa: ${km(trace)}. ` + (!(total > 0) ? 'Sem o comprimento da fibra, a sobra de cabo não entra na conta.'
					: Math.abs(extra) < .05 ? 'Sem sobra de cabo na conta.' : extra > 0 ? `Sobra de cabo: ${extra.toLocaleString('pt-BR', {maximumFractionDigits: 1})}%.` : 'A fibra está menor que o desenho: confira o número.');
				const origin = side === 'start' ? object.geom[0][0] : object.geom[object.geom.length - 1].slice(-1)[0];
				L.circleMarker(origin, {radius: 8, color: '#fff', weight: 3, fillColor: '#0275b8', fillOpacity: 1}).bindTooltip('OTDR aqui', {permanent: true, direction: 'top', offset: [0, -8]}).addTo(this.preview);
				mark.disabled = true;
				if (meters === null || meters < 0) { result.replaceChildren(el('p', {class: 'bb-muted'}, dist.value.trim() ? 'Escreva a distância em km, por exemplo 23,4.' : 'Escreva a distância até o rompimento.')); return; }
				if (meters * 1000 > real * 1.001) { result.replaceChildren(el('p', {class: 'bb-error-text'}, `A rota tem ${km(real)}. Confira a distância e a ponta.`)); return; }
				const at = BbFile.locate(object.geom, meters * 1000 * trace / real, side);
				found = {point: at.point, meters: Math.round(meters * 1000)};
				mark.disabled = false;
				L.polyline(at.path, {color: '#e02f2f', weight: 5, opacity: .85, interactive: false}).addTo(this.preview);
				this.faultMarker(at.point, 'Rompimento').addTo(this.preview);
				const near = this.nearestPoint(at.point, 5000);
				result.replaceChildren(el('b', {}, at.point.map((n) => n.toFixed(6)).join(', ')),
					near ? el('div', {class: 'bb-muted'}, `A ${km(near.far)} de ${near.object.name}, em linha reta`) : '',
					this.placeLinks(at.point),
					el('p', {class: 'bb-muted bb-hint'}, 'Ponto aproximado: a sobra de cabo não é igual em todo o trajeto.' + (object.geom.length > 1 ? ` Esta rota tem ${object.geom.length} trechos separados, contados na ordem do desenho.` : '')));
				if (move) this.map.setView(at.point, Math.max(this.map.getZoom(), 14), {animate: false});
			};
			const setRoute = () => {
				object = this.objects.get(route.value);
				side = 'start';
				fiber.value = object.info?.fiber_m ? inKm(object.info.fiber_m) : '';
				fiber.placeholder = inKm(Math.round(lengthOf(object.geom)));
				const names = this.endNames(object);
				const pick = el('select', {}, Object.entries(names).map(([value, label]) => el('option', {value}, label)));
				pick.addEventListener('change', () => { side = pick.value; draw(); });
				from.replaceChildren(BbUi.menu(pick, {label: 'Medido a partir de'}));
				draw();
				this.map.fitBounds(this.boundsOf(object.objectid), {paddingTopLeft: [60, 40], paddingBottomRight: [this.map.getSize().x > 720 ? 392 : 40, 50], maxZoom: 15, animate: false});
			};
			route.addEventListener('change', setRoute);
			dist.addEventListener('input', () => draw());
			dist.addEventListener('keydown', (e) => { if (e.key === 'Enter') draw(true); });
			fiber.addEventListener('input', () => draw());
			const close = () => { this.preview.remove(); this.mode = 'view'; this.panel.hidden = true; this.panel.replaceChildren(); };
			this.enter('form', 'fault', close);
			this.showPanel('Localizar rompimento', [
				this.field('Rota', BbUi.menu(route, {label: 'Rota'})),
				this.field('Medido a partir de', from),
				el('p', {class: 'bb-muted bb-hint'}, 'Confira no mapa se "OTDR aqui" está na ponta certa.'),
				this.field('Distância até o rompimento (km)', dist),
				this.field('Comprimento total da fibra (km)', fiber),
				note, result,
				el('div', {class: 'bb-actions'}, button('Ver de perto', () => draw(true), this.config.can_edit ? 'btn-alt' : ''), this.config.can_edit && mark, button('Fechar', close))
			], close, '');
			setRoute();
			dist.focus();
		}

		/* ----- potência esperada ----- */

		/* RX esperado num lado da rota, pelos valores gravados nela; null quando não há conta ou falta o TX do outro lado. */
		expected(object, index, side) {
			const set = object.info?.optic;
			if (!set) return null;
			const other = side === 'a' ? 'b' : 'a', tx = set['tx_' + other] ?? Optic.read(this.status[object.objectid]?.links?.[index]?.[other]?.tx);
			return tx === null ? null : tx - Optic.loss(object.info.fiber_m || object.length_m, {...Optic.DEFAULTS, ...set}).total;
		}

		opticForm(id = null) {
			const {lines} = this, edit = this.config.can_edit;
			this.dismissFocus(false);
			id ??= this.selected;
			let object = this.objects.get(id)?.type === LINE ? this.objects.get(id) : null, index = 0, wave = '1550', values = null, dirty = false, autoSplices = true;
			this.select(null);
			const route = el('select', {}, el('option', {value: '', selected: !object}, 'Enlace novo, sem rota'), lines.map((line) => el('option', {value: line.objectid, selected: line === object}, line.name)));
			const input = (name, hint = '') => el('input', {type: 'text', inputMode: 'decimal', placeholder: hint, 'data-name': name});
			const nodes = {km: input('km', 'Ex.: 67,3'), tx_a: input('tx_a', 'Ex.: 2'), tx_b: input('tx_b', 'Ex.: 2'), att: input('att'), splices: input('splices'), splice_db: input('splice_db'), connectors: input('connectors'),
				connector_db: input('connector_db'), extra: input('extra'), gain: input('gain'), sens: input('sens', 'Ex.: -24')};
			const text = (value) => value === null || value === undefined ? '' : value.toLocaleString('pt-BR', {maximumFractionDigits: 3, useGrouping: false});
			const read = (name) => decimal(nodes[name].value.replace('−', '-').replace(/^\s*\+/, ''));
			const waves = el('div'), pairs = el('div'), txs = el('div', {class: 'bb-optic-grid'}), result = el('div', {class: 'bb-optic-result', 'aria-live': 'polite'}), note = el('p', {class: 'bb-muted bb-hint'});
			const now = (side) => object && this.status[object.objectid]?.links?.[index]?.[side];
			const live = (side) => Optic.read(now(side)?.tx);
			const nameOf = (side) => {
				const {a, b} = object?.links[index] || {}, name = (side === 'a' ? a : b)?.host_name;
				// O mesmo equipamento nos dois lados: só o nome não diz qual é qual.
				return !name ? `Lado ${side.toUpperCase()}` : a?.host_name === b?.host_name ? `${name} (lado ${side.toUpperCase()})` : name;
			};
			const hasEnds = () => !!object?.links.length;
			const save = button('Salvar na rota', () => this.saving(async () => {
				const {meters, set} = values, target = object, typed = meters !== Math.round(target.info?.fiber_m || lengthOf(target.geom));
				await this.edit('save_info', {objectid: target.objectid, info: {optic: set, ...(typed ? {fiber_m: meters} : {})}});
				close();
				await this.load();
				this.select(target.objectid);
				this.message('Potência esperada gravada na rota.');
			}), '');
			const forget = this.confirmButton('Tirar da rota', 'Tirar mesmo?', async () => {
				const target = object;
				await this.edit('save_info', {objectid: target.objectid, info: {optic: null}});
				close();
				await this.load();
				this.select(target.objectid);
			});

			const draw = () => {
				values = null;
				save.disabled = true;
				const kilometers = read('km');
				if (autoSplices && document.activeElement !== nodes.splices) nodes.splices.value = kilometers > 0 ? text(Optic.splices(kilometers * 1000)) : '';
				const wrong = (message) => result.replaceChildren(el('p', {class: 'bb-muted'}, message));
				if (!(kilometers > 0) || kilometers > 20000) { wrong('Escreva o comprimento da fibra em km, por exemplo 67,3.'); return; }
				const set = {wave};
				for (const [name, label] of Object.entries({att: 'a perda da fibra', splices: 'as emendas', splice_db: 'a perda por emenda', connectors: 'os conectores', connector_db: 'a perda por conector', extra: 'a perda extra', gain: 'o ganho'})) {
					set[name] = name === 'splices' && autoSplices ? Optic.splices(kilometers * 1000) : read(name) ?? (nodes[name].value.trim() ? NaN : 0);
					if (!(set[name] >= 0)) { result.replaceChildren(el('p', {class: 'bb-error-text'}, `Confira ${label}: use um número, por exemplo 0,5.`)); return; }
				}
				for (const name of ['tx_a', 'tx_b', 'sens']) {
					set[name] = read(name);
					if (set[name] === null && nodes[name].value.trim()) { result.replaceChildren(el('p', {class: 'bb-error-text'}, `Confira ${name === 'sens' ? 'a sensibilidade' : 'o TX'}: use um número em dBm, por exemplo -18,5.`)); return; }
				}
				const meters = Math.round(kilometers * 1000), loss = Optic.loss(meters, set);
				const parts = [['Fibra', loss.fiber], ['emendas', loss.splices], ['conectores', loss.connectors], ['extra', loss.extra], ['ganho', -loss.gain]].filter(([name, value]) => value || name === 'Fibra');
				// Cada coluna é quem recebe: o TX é o do outro lado.
				const ways = (hasEnds() ? [['a', 'b'], ['b', 'a']] : [['b', 'a']]).map(([side, from]) => {
					const tx = set['tx_' + from], hoped = tx === null ? null : tx - loss.total, rx = Optic.read(now(side)?.rx), dark = !!now(side)?.rx && rx === null;
					return {side, hoped, rx, dark, gap: hoped !== null && rx !== null ? rx - hoped : null, margin: set.sens !== null && (rx ?? hoped) !== null ? (rx ?? hoped) - set.sens : null};
				});
				const row = (label, cell, cls = '') => { const cells = ways.map(cell); return cells.some((one) => one !== null) && el('tr', {class: cls}, el('th', {scope: 'row'}, label), cells.map((one) => el('td', {}, one ?? '–'))); };
				const low = ways.some(({gap}) => gap !== null && gap <= -Optic.WARN), high = ways.some(({gap}) => gap !== null && gap >= Optic.WARN), weak = ways.some(({margin}) => margin !== null && margin < Optic.WARN);
				result.replaceChildren(...[
					el('p', {}, 'Perda total ', el('b', {}, `${oneDecimal(loss.total)} dB`), el('span', {class: 'bb-muted'}, ' · ' + parts.map(([name, value]) => `${name} ${oneDecimal(value)}`).join(' · '))),
					ways.some(({hoped}) => hoped !== null) ? el('table', {},
						hasEnds() && el('thead', {}, el('tr', {}, el('th', {}, 'Quem recebe'), ways.map(({side}) => el('th', {scope: 'col'}, nameOf(side))))),
						el('tbody', {}, [
							row('RX esperado', ({hoped}) => hoped === null ? null : `${oneDecimal(hoped)} dBm`, 'bb-optic-main'),
							row('Medido agora', ({rx, dark}) => dark ? 'sem luz' : rx === null ? null : `${oneDecimal(rx)} dBm`),
							row('Diferença', ({gap}) => gap === null ? null : el('span', {class: Math.abs(gap) >= Optic.WARN ? 'bb-loss' : ''}, Math.abs(gap) < .05 ? 'igual' : `${oneDecimal(Math.abs(gap))} dB ${gap < 0 ? 'abaixo' : 'acima'}`)),
							row('Margem', ({margin}) => margin === null ? null : el('span', {class: margin < Optic.WARN ? 'bb-loss' : ''}, `${oneDecimal(margin)} dB`))
						])) : el('p', {class: 'bb-muted'}, 'Escreva o TX em dBm para ver quanto deve chegar.'),
					low && el('p', {class: 'bb-loss'}, 'Chega menos luz do que deveria: confira emendas, conectores e curvas da fibra.'),
					!low && high && el('p', {class: 'bb-muted'}, 'Chega mais luz do que a conta prevê: as perdas podem estar altas demais ou há um amplificador no caminho.'),
					weak && el('p', {class: 'bb-loss'}, 'Margem baixa: o sinal fica perto ou abaixo do mínimo que o SFP aceita.')
				].filter(Boolean));
				if (object) {
					// Fica gravado só o TX escrito à mão: o lido pelo Zabbix muda e é usado na hora.
					for (const side of ['a', 'b']) if (set['tx_' + side] !== null && live(side) !== null && Math.abs(set['tx_' + side] - live(side)) < .05) set['tx_' + side] = null;
					if (autoSplices) set.splices = null;
					values = {meters, set};
					save.disabled = false;
				}
			};
			const drawWaves = () => waves.replaceChildren(BbUi.choices({label: 'Comprimento de onda', kind: 'segments', value: wave, options: {1310: '1310 nm', 1550: '1550 nm'}, onchange: (value) => {
				wave = String(value);
				nodes.att.value = text(Optic.ATT[wave]);
				dirty = true;
				draw();
			}}));
			const setEnds = () => {
				const set = object?.info?.optic || {};
				for (const side of ['a', 'b']) nodes['tx_' + side].value = text(set['tx_' + side] ?? live(side));
				txs.replaceChildren(...(hasEnds() ? ['a', 'b'].map((side) => this.field(`TX de ${nameOf(side)} (dBm)`, nodes['tx_' + side])) : [this.field('TX (dBm)', nodes.tx_a)]));
				draw();
			};
			const setRoute = () => {
				object = this.objects.get(route.value) || null;
				index = 0;
				dirty = false;
				const set = {...Optic.DEFAULTS, ...object?.info?.optic}, meters = object && (object.info?.fiber_m || Math.round(lengthOf(object.geom)));
				wave = set.wave;
				autoSplices = set.splices === null;
				nodes.km.value = meters ? inKm(meters) : '';
				for (const name of ['att', 'splices', 'splice_db', 'connectors', 'connector_db', 'extra', 'gain', 'sens']) nodes[name].value = text(set[name]);
				note.textContent = !object ? 'Para planejar um enlace que ainda não está no mapa.' : object.info?.fiber_m ? 'Comprimento da fibra gravado na rota.' : 'Comprimento do desenho no mapa. A fibra costuma ser maior: troque se tiver a medida do OTDR.';
				pairs.replaceChildren();
				if (object?.links.length > 1) {
					const pick = el('select', {}, object.links.map((link, i) => el('option', {value: i}, `Par ${i + 1} · ${[link.a, link.b].map((end) => end?.host_name || '–').join(' ↔ ')}`)));
					pick.addEventListener('change', () => { index = +pick.value; setEnds(); });
					pairs.append(this.field('Par de portas', BbUi.menu(pick, {label: 'Par de portas'})));
				}
				save.hidden = !object;
				forget.hidden = !object?.info?.optic;
				drawWaves();
				setEnds();
				if (object) this.map.fitBounds(this.boundsOf(object.objectid), {paddingTopLeft: [60, 40], paddingBottomRight: [this.map.getSize().x > 720 ? 392 : 40, 50], maxZoom: 15, animate: false});
			};
			route.addEventListener('change', setRoute);
			for (const [name, node] of Object.entries(nodes)) node.addEventListener('input', () => {
				if (name === 'splices') autoSplices = !node.value.trim();
				dirty = true;
				draw();
			});
			// A quantidade automática só volta ao sair do campo vazio, para não atrapalhar quem digita.
			nodes.splices.addEventListener('blur', () => draw());
			const close = () => { this.mode = 'view'; this.panel.hidden = true; this.panel.replaceChildren(); };
			this.enter('form', 'optic', close, () => edit && !!object && dirty);
			this.showPanel('Potência esperada', [
				this.field('Rota', BbUi.menu(route, {label: 'Rota'})), pairs,
				el('div', {class: 'bb-optic-grid'}, this.field('Fibra (km)', nodes.km), this.field('Comprimento de onda', waves)), note,
				txs, result,
				el('details', {class: 'bb-optic-more'}, el('summary', {}, 'Ajustar perdas'),
					el('div', {class: 'bb-optic-grid'},
						this.field('Perda da fibra (dB/km)', nodes.att), this.field('Perda extra: DIO, mux (dB)', nodes.extra),
						this.field('Emendas', nodes.splices), this.field('Perda por emenda (dB)', nodes.splice_db),
						this.field('Conectores', nodes.connectors), this.field('Perda por conector (dB)', nodes.connector_db),
						this.field('Ganho de amplificador (dB)', nodes.gain), this.field('Sensibilidade do SFP (dBm)', nodes.sens)),
					el('p', {class: 'bb-muted bb-hint'}, 'Emendas: uma a cada 4 km, até você escrever outro número. A sensibilidade está na ficha do SFP e mostra a margem.')),
				el('p', {class: 'bb-muted bb-hint'}, 'É uma estimativa: a leitura do próprio SFP pode errar de 2 a 3 dB.'),
				el('div', {class: 'bb-actions'}, edit && save, edit && forget, button('Fechar', close))
			], close, '');
			setRoute();
			(object ? nodes.km : route).focus?.();
		}

		/* ----- relatórios ----- */

		reportForm(tab = 'outages') {
			this.select(null);
			const close = () => { this.reportTurn = null; this.mode = 'view'; this.panel.hidden = true; this.panel.replaceChildren(); this.panel.classList.remove('bb-wide'); };
			this.enter('form', 'report', close);
			const body = el('div');
			const show = (name) => { this.reportTurn = {}; name === 'outages' ? this.outageReport(body, this.reportTurn) : this.lightReport(body); };
			this.showPanel('Relatórios', [
				BbUi.choices({label: 'Relatório', kind: 'segments', value: tab, options: {outages: 'Quedas', light: 'Potência óptica'}, onchange: show}), body
			], close, '');
			this.panel.classList.add('bb-wide');
			show(tab);
		}

		async outageReport(body, turn) {
			const lines = [...this.groups.map(({groupid, name}) => ({groupid, name})), ...this.services.filter((line) => this.shapes.has(line.objectid) && line.links.some((link) => link.a || link.b)), ...this.lines.filter((line) => line.links.length)];
			const tag = (line) => line.groupid ? 'Entrega protegida' : line.type === SERVICE ? BbService.KINDS[kindOf(line)].label : '';
			const list = el('div', {class: 'bb-report'}), state = el('p', {class: 'bb-muted'}), rows = [];
			const days = this.reportDays || '30';
			const csv = button('Baixar planilha', () => {
				const kind = (line) => tag(line) || 'Rota';
				const table = [['Tipo', 'Nome', 'Início', 'Fim', 'Duração (min)']], sum = [['Tipo', 'Nome', 'Disponibilidade (%)', 'Quedas', 'Tempo fora (min)', 'Dados desde']];
				const minutes = (s) => (s / 60).toLocaleString('pt-BR', {maximumFractionDigits: 1, useGrouping: false});
				for (const {line, data, up} of rows) {
					sum.push([kind(line), line.name, up === null ? 'sem dado' : up.toLocaleString('pt-BR', {maximumFractionDigits: 3}), up === null ? '' : data.outages.length, up === null ? '' : minutes(data.down), data.since ? moment(data.since) : '']);
					for (const [start, end] of data.outages) table.push([kind(line), line.name, moment(start), end ? moment(end) : 'ainda fora', minutes((end ?? data.now) - start)]);
				}
				BbFile.save(`quedas-${days}-dias-${today()}.csv`, BbFile.csv([...sum, [], ...table]));
			});
			csv.disabled = true;
			body.replaceChildren(
				BbUi.choices({label: 'Período', kind: 'segments', value: days, options: {7: '7 dias', 30: '30 dias', 90: '90 dias'}, onchange: (value) => {
					this.reportDays = value;
					this.reportTurn = {};
					this.outageReport(body, this.reportTurn);
				}}), state, list, el('div', {class: 'bb-links'}, csv));
			if (!lines.length) { state.textContent = 'Nenhuma rota com porta vinculada nas camadas marcadas.'; return; }

			const draw = () => {
				rows.sort((a, b) => !!b.line.groupid - !!a.line.groupid || (b.line.type === SERVICE) - (a.line.type === SERVICE) || (a.up ?? 101) - (b.up ?? 101) || a.line.name.localeCompare(b.line.name, 'pt-BR', {numeric: true}));
				list.replaceChildren(...rows.map(({line, data, up}) => {
					const partial = data.since && data.since - (data.now - days * 86400) > 7200;
					const facts = up === null ? [tag(line), 'Sem histórico do estado do link'] : [tag(line), plural(data.outages.length, 'queda', 'quedas'), data.down > 0 && span(data.down) + ' fora',
						partial && 'só há dados desde ' + moment(data.since), data.missing > 0 && `${plural(data.missing, 'porta', 'portas')} sem estado do link`];
					const head = [el('div', {class: 'bb-report-name'}, el('b', {}, line.name), el('strong', {}, percent(up))), el('div', {class: 'bb-muted'}, facts.filter(Boolean).join(' · '))];
					return data.outages.length ? el('details', {}, el('summary', {}, ...head), el('ol', {}, [...data.outages].reverse().slice(0, 50).map(([start, end]) =>
						el('li', {}, el('span', {}, moment(start)), el('b', {}, end ? span(end - start) : 'ainda fora')))),
						data.outages.length > 50 && el('p', {class: 'bb-muted'}, 'Mostrando as 50 últimas. A planilha traz todas.')) : el('div', {class: 'bb-report-row'}, ...head);
				}));
			};
			// Poucas por vez, para não pesar no banco do Zabbix.
			const queue = [...lines];
			let failed = 0;
			const work = async () => {
				for (let line; (line = queue.shift()) && this.reportTurn === turn;) {
					try {
						const data = await this.request('bbmap.outages', {...(line.groupid ? {groupid: line.groupid} : {objectid: line.objectid}), days});
						const time = data.now - (data.since ?? data.now);
						rows.push({line, data, up: time > 0 ? 100 * (1 - Math.min(1, data.down / time)) : null});
					}
					catch (e) { failed++; }
					if (this.reportTurn !== turn) return;
					state.textContent = queue.length ? `Lendo ${rows.length + failed} de ${lines.length}…` : 'Lendo…';
					draw();
				}
			};
			state.textContent = 'Lendo…';
			await Promise.all([work(), work()]);
			if (this.reportTurn !== turn) return;
			csv.disabled = !rows.length;
			state.textContent = (failed ? `${plural(failed, 'rota não pôde ser lida', 'rotas não puderam ser lidas')}. ` : '') + 'A rota conta como caída quando qualquer porta dela fica sem link.' + (this.groups.length ? ' A entrega protegida, só quando todos os caminhos caem juntos.' : '');
		}

		lightReport(body) {
			const rows = this.lines.flatMap((line) => line.links.flatMap((link, index) => ['a', 'b'].filter((side) => link[side]?.keys?.rx).map((side) => {
				const now = this.status[line.objectid]?.links?.[index]?.[side], rx = now?.rx ? parseFloat(now.rx) : null;
				return {line, index, side, end: link[side], now, rx, loss: link[side].ref && rx !== null ? link[side].ref.rx - rx : null};
			})));
			rows.sort((a, b) => (b.loss ?? -99) - (a.loss ?? -99) || (a.rx ?? 99) - (b.rx ?? 99));
			// -40 dBm é o que o equipamento informa quando não chega luz: não serve de referência.
			const fresh = rows.filter(({end, rx, now}) => !end.ref && rx !== null && rx > -39 && ['ok', 'high'].includes(now.state));
			const db = (n) => n.toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 1});
			body.replaceChildren(
				el('p', {class: 'bb-muted'}, rows.length ? 'Do sinal que mais piorou para o que menos piorou. A rota fica amarela quando passa do limite.' : 'Nenhuma porta com potência RX vinculada nas camadas marcadas.'),
				el('div', {class: 'bb-report'}, rows.map(({line, end, now, rx, loss}) => el('div', {class: 'bb-report-row'},
					el('div', {class: 'bb-report-name'}, el('b', {}, line.name), el('strong', {}, rx === null ? '–' : `${db(rx)} dBm`)),
					el('div', {class: 'bb-muted'}, `${end.host_name} · ${portName(end, now)}`),
					el('div', {class: now?.rx_loss !== undefined ? 'bb-loss' : 'bb-muted'}, !end.ref ? 'Sem potência normal gravada' : loss === null ? `Normal ${db(end.ref.rx)} dBm`
						: `Normal ${db(end.ref.rx)} dBm · ${loss >= .05 ? db(loss) + ' dB abaixo' : loss <= -.05 ? db(-loss) + ' dB acima' : 'igual'}`)))),
				this.config.can_edit && fresh.length ? el('div', {}, el('p', {class: 'bb-muted'}, `Com as rotas funcionando bem, grave a potência de agora como a normal. O aviso vem quando o sinal cair 3 dB.`),
					button(`Gravar potência normal em ${plural(fresh.length, 'porta', 'portas')}`, async (e) => {
						e.target.disabled = true;
						try {
							await this.edit('save_refs', {refs: fresh.map(({line, index, side, rx}) => ({objectid: line.objectid, index, side, rx, drop: 3}))});
							await this.load();
							if (this.mode === 'form') this.lightReport(body);
							this.message('Potência normal gravada.');
						}
						catch (error) { e.target.disabled = false; this.message(error.message, true); }
					}, '')) : '');
		}

		/* ----- exportar, backup e restauração ----- */

		exportForm() {
			this.select(null);
			const close = () => { this.mode = 'view'; this.panel.hidden = true; this.panel.replaceChildren(); };
			this.enter('form', 'export', close);
			const layer = el('select', {}, el('option', {value: ''}, 'Todas as camadas'), this.layers.map(({layerid, name}) => el('option', {value: layerid}, name)));
			const file = el('input', {type: 'file', accept: '.json', hidden: true, onchange: () => { if (file.files[0]) this.readBackup(file.files[0]); }});
			this.showPanel('Exportar', [
				el('h5', {}, 'Google Earth'),
				this.field('Camada', BbUi.menu(layer, {label: 'Camada'})),
				button('Baixar KMZ', async () => {
					const layers = this.layers.filter(({layerid}) => !layer.value || layerid === layer.value), ids = new Set(layers.map(({layerid}) => layerid));
					const objects = [...this.objects.values()].filter((object) => ids.has(object.layerid));
					if (!objects.length) { this.message('Não há nada para exportar nesta camada.', true); return; }
					const title = layers.length === 1 ? layers[0].name : 'Mapa de rotas';
					BbFile.save(`${title} ${today()}.kmz`, await BbFile.kmz(title, layers, objects));
				}, ''),
				el('p', {class: 'bb-muted'}, 'Leva o desenho, os nomes, as cores e as observações. As portas vinculadas não vão.'),
				...(this.config.can_edit ? [
					el('h5', {}, 'Backup'),
					el('p', {class: 'bb-muted'}, 'Guarda tudo: camadas, rotas, portas vinculadas, enlaces protegidos, serviços, animação e sons. Serve também para levar o mapa a outro Zabbix. O arquivo mostra a sua rede: guarde em lugar seguro.'),
					el('div', {class: 'bb-row'}, button('Baixar backup', () => this.saveBackup().catch((e) => this.message(e.message, true)), ''), button('Restaurar…', () => { file.value = ''; file.click(); })), file
				] : []),
				el('div', {class: 'bb-actions'}, button('Fechar', close))
			], close);
		}

		async saveBackup(prefix = 'mapa-de-rotas-backup') {
			const data = await this.request('bbmap.backup');
			const time = new Date().toTimeString().slice(0, 5).replace(':', 'h');
			BbFile.save(`${prefix}-${today()}-${time}.json`, new Blob([JSON.stringify(data)], {type: 'application/json'}));
			this.message(data.hidden ? `Backup baixado, sem ${plural(data.hidden, 'vínculo', 'vínculos')} de hosts que o seu usuário não vê.` : 'Backup baixado.', data.hidden > 0);
		}

		async readBackup(file) {
			let data, hosts;
			try {
				try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
				if (data?.format !== 'bbmap-backup' || !Array.isArray(data.layers) || !Array.isArray(data.objects)) throw new Error('Este arquivo não é um backup do Mapa de rotas.');
				if (data.version !== 1) throw new Error('Este backup é de uma versão mais nova do módulo. Atualize o módulo antes.');
				const names = [...new Set(data.objects.flatMap((object) => [object.host, ...(object.hosts || []), ...(object.env || []), ...(object.links || []).flatMap((link) => [link.a?.host, link.b?.host])]).concat((data.groups || []).flatMap(({lag}) => [lag?.a?.host, lag?.b?.host])).filter(Boolean))];
				hosts = names.length ? (await this.edit('find_hosts', {hosts: names})).hosts : {};
				data.lost = names.filter((name) => !hosts[name]);
			}
			catch (e) { this.message(e.message, true); return; }

			const close = () => { this.mode = 'view'; this.panel.hidden = true; this.panel.replaceChildren(); };
			this.enter('form', 'export', close);
			let replace = false;
			const progress = el('p', {class: 'bb-muted'});
			const warn = el('p', {class: 'bb-error-text', hidden: true}, `Apaga ${plural(this.layers.length, 'camada', 'camadas')} e ${plural(this.objects.size, 'item', 'itens')} que estão no mapa agora. Antes, baixa um backup deles.`);
			const go = this.confirmButton('Restaurar', 'Restaurar mesmo?', async () => { await this.restore(data, hosts, replace, progress, close); });
			this.showPanel('Restaurar backup', [
				el('p', {}, `${plural(data.layers.length, 'camada', 'camadas')} e ${plural(data.objects.length, 'item', 'itens')}, de ${new Date(data.created).toLocaleString('pt-BR')}`),
				data.lost.length > 0 && el('p', {class: 'bb-error-text'}, `${plural(data.lost.length, 'host não existe', 'hosts não existem')} neste Zabbix e ${data.lost.length === 1 ? 'fica' : 'ficam'} sem vínculo: ${data.lost.slice(0, 8).join(', ')}${data.lost.length > 8 ? '…' : ''}`),
				BbUi.choices({label: 'Como restaurar', kind: 'segments', value: 'add', options: {add: 'Acrescentar', replace: 'Substituir tudo'}, onchange: (value) => { replace = value === 'replace'; warn.hidden = !replace; }}),
				el('p', {class: 'bb-muted'}, 'Acrescentar cria camadas novas e não mexe no que já existe.'),
				warn, progress,
				el('div', {class: 'bb-actions'}, go, button('Cancelar', close))
			].filter(Boolean), close);
		}

		/* Grava tudo em camadas novas e só no fim apaga as antigas. Se falhar no meio, desfaz. */
		async restore(data, hosts, replace, progress, close) {
			const old = this.layers.map(({layerid}) => layerid), oldGroups = this.groups.map(({groupid}) => groupid), oldServices = this.services.map(({objectid}) => objectid), created = [], saved = [], ids = {};
			this.leave = null;
			for (const node of this.panel.querySelectorAll('button')) node.disabled = true;
			try {
				if (replace && this.objects.size) await this.saveBackup('mapa-de-rotas-antes-de-restaurar');
				for (const layer of data.layers) {
					ids[layer.layerid] = (await this.edit('save_layer', {name: layer.name, visible: layer.visible == 1})).layerid;
					created.push(ids[layer.layerid]);
				}
				const end = (value) => {
					if (!value || !hosts[value.host]) return undefined;
					const {host, ...rest} = value;
					return {...rest, hostid: hosts[host]};
				};
				const objects = data.objects.map(({host, hosts: more, rack, spot, env, ...object}) => {
					const byHost = (all) => Object.fromEntries(Object.entries(all || {}).filter(([name]) => hosts[name]).map(([name, value]) => [hosts[name], value]));
					const [hostid = null, ...others] = [host, ...(more || [])].map((name) => hosts[name]).filter(Boolean);
					return {...object, layerid: object.type === SERVICE ? '0' : ids[object.layerid], hostid, ...((others.length || rack || spot || env) && {info: {...object.info, env: (env || []).map((name) => hosts[name]).filter(Boolean), hosts: others, rack: byHost(rack), ...spot && {spot: byHost(spot)}}}),
					links: (object.links || []).map((link) => ({a: end(link.a), b: end(link.b)})).filter((link) => object.type === SERVICE || link.a || link.b)};
				});
				await this.saveBatches(objects, (done) => { progress.textContent = `Gravando ${done} de ${objects.length}…`; }, saved);
				for (const group of data.groups || []) {
					// Par de portas que perdeu os dois hosts não entrou na rota: os seguintes mudaram de posição.
					const pairOf = ({object, pair}) => {
						const links = (data.objects[object].links || []).map((link) => !!(end(link.a) || end(link.b)));
						return links[pair] ? links.slice(0, pair).filter(Boolean).length : undefined;
					};
					const paths = group.paths.map((path) => path.filter(({object}) => saved[object] !== undefined).map((member) => {
						const pair = member.pair === undefined ? undefined : pairOf(member);
						return {route: saved[member.object], ...(pair !== undefined && {pair})};
					})).filter((path) => path.length);
					if (paths.length > 1) await this.edit('save_group', {name: group.name, lag: {a: end(group.lag?.a), b: end(group.lag?.b)}, paths});
				}
			}
			catch (e) {
				let text = 'Nada foi restaurado: ' + e.message;
				for (const layerid of created) {
					try { await this.edit('delete_layer', {layerid}); }
					catch (undo) { text = `A restauração parou no meio: ${e.message} Confira as camadas criadas.`; }
				}
				const services = saved.filter((id, i) => data.objects[i].type === SERVICE);
				if (services.length) try { await this.edit('delete_objects', {objectids: services}); }
				catch (undo) { text = `A restauração parou no meio: ${e.message} Confira os serviços criados.`; }
				close();
				await this.load();
				this.message(text, true);
				return;
			}
			try {
				if (replace) {
					for (const layerid of old) await this.edit('delete_layer', {layerid});
					if (oldServices.length) await this.edit('delete_objects', {objectids: oldServices});
					for (const groupid of oldGroups) await this.edit('delete_group', {groupid});
					if (data.animation) await this.edit('save_animation', {animation: data.animation});
					if (data.sound) await this.edit('save_sound', {sound: data.sound});
				}
				close();
				await this.load(true);
				this.message(`${plural(data.objects.length, 'item restaurado', 'itens restaurados')}.`);
			}
			catch (e) {
				close();
				await this.load();
				this.message('O backup entrou, mas a limpeza do que havia antes parou no meio: ' + e.message, true);
			}
		}

		/* Lotes por quantidade e por pontos, para caber no limite de envio do Zabbix. */
		async saveBatches(items, onprogress, created = []) {
			for (let i = 0; i < items.length;) {
				const batch = [];
				for (let points = 0; i < items.length && batch.length < 200 && points < 50000; i++) {
					batch.push(items[i]);
					points += items[i].type === POINT ? 1 : items[i].geom.reduce((sum, part) => sum + part.length, 0);
				}
				created.push(...(await this.edit('save_objects', {objects: batch})).objectids);
				onprogress(created.length);
			}
			return created;
		}

		/* ----- seleção múltipla ----- */

		startMulti() {
			if (!this.guard()) return;
			this.select(null);
			this.enter('multi', 'check', () => this.endMulti(), () => this.multi.size > 1);
			this.renderTree();
			this.multiBar();
		}

		toggleMulti(ids) {
			const remove = ids.every((id) => this.multi.has(id));
			for (const id of ids) {
				remove ? this.multi.delete(id) : this.multi.add(id);
				this.style(id);
			}
			this.renderTree();
			this.multiBar();
		}

		multiBar() {
			const count = this.multi.size;
			const total = [...this.multi].reduce((sum, id) => sum + this.objects.get(id).length_m, 0);
			this.setBar(
				count ? `${plural(count, 'rota', 'rotas')} · ${km(total)}` : 'Clique nas rotas, no mapa ou na lista.',
				...(count > 1 ? [button('Juntar em uma', () => this.join(), '')] : []),
				...(count ? [this.confirmButton('Apagar', `Apagar ${plural(count, 'rota', 'rotas')}?`, async () => {
					await this.edit('delete_objects', {objectids: [...this.multi]});
					this.endMulti();
					await this.load();
				})] : []),
				button('Sair', () => this.endMulti())
			);
		}

		endMulti() {
			const ids = [...this.multi];
			this.multi.clear();
			this.mode = 'view';
			ids.forEach((id) => this.style(id));
			this.setBar();
			this.renderTree();
		}

		join() {
			const objects = [...this.multi].map((id) => this.objects.get(id));
			if (objects.some((o) => o.links.some((link) => ['a', 'b'].some((s) => link[s]?.keep !== undefined)))) {
				this.message('Uma das rotas tem porta de um host que você não vê. Peça a quem tem acesso para juntar.', true);
				return;
			}
			const ids = [...this.multi], first = objects.reduce((a, b) => a.length_m >= b.length_m ? a : b);
			const links = objects.flatMap((o) => clone(o.links));
			if (links.length > 20) { this.message('A rota final passaria de 20 vínculos.', true); return; }
			this.endMulti();
			ids.forEach((id) => this.shapes.get(id)?.remove());
			this.objectForm({type: LINE, layerid: first.layerid, name: first.name, grp: first.grp, color: first.color, width: first.width,
				descr: first.descr, geom: BackboneMap.chain(objects.flatMap((o) => clone(o.geom))), links}, ids);
		}

		/* Emenda trechos cujas pontas se tocam (até 2 m), virando-os quando preciso. */
		static chain(parts) {
			const near = (a, b) => Math.abs(a[0] - b[0]) < 0.0001 && L.latLng(a).distanceTo(b) <= 2;
			const result = [];
			while (parts.length) {
				let line = parts.shift(), changed = true;
				while (changed) {
					changed = false;
					for (let i = 0; i < parts.length; i++) {
						const part = parts[i], start = line[0], end = line[line.length - 1];
						if (near(end, part[0])) line = line.concat(part.slice(1));
						else if (near(end, part[part.length - 1])) line = line.concat(part.slice(0, -1).reverse());
						else if (near(start, part[part.length - 1])) line = part.concat(line.slice(1));
						else if (near(start, part[0])) line = part.slice(1).reverse().concat(line);
						else continue;
						parts.splice(i, 1);
						changed = true;
						break;
					}
				}
				result.push(line);
			}
			return result;
		}

		/* ----- importação ----- */

		async importFile(file) {
			let data;
			this.message('Lendo ' + file.name + '…');
			try { data = await Kml.read(file); }
			catch (e) { this.message(e.message, true); return; }
			if (!data.items.length) {
				this.message(data.links ? 'O arquivo só tem um link para outro mapa. No Google Earth, salve o conteúdo e não o link.' : 'Não há rotas nem pontos neste arquivo.', true);
				return;
			}
			this.toast?.remove();
			this.select(null);

			const groups = new Map();
			for (const item of data.items) groups.set(item.grp, [...(groups.get(item.grp) || []), item]);
			const on = new Set(groups.keys());
			const types = {[LINE]: true, [POINT]: true, [AREA]: true};
			const chosen = () => data.items.filter((item) => on.has(item.grp) && types[item.type]);
			const summary = el('p'), layer = this.layerSelect('new');
			layer.setName(data.name);
			layer.select.value = 'new';
			layer.node.firstChild.dispatchEvent(new Event('change'));
			this.preview = L.layerGroup().addTo(this.map);
			const total = (type) => data.items.filter((item) => item.type === type).length;

			const refresh = () => {
				const items = chosen();
				this.preview.clearLayers();
				for (const item of items) {
					this.shape(item).setStyle(item.type === POINT ? {color: '#fff', weight: 1, fillColor: item.color, fillOpacity: 1}
						: {color: item.color, weight: item.width, fillOpacity: 0.15}).bindTooltip(document.createTextNode(item.name).textContent.replace(/[<>&]/g, ' '), {sticky: true}).addTo(this.preview);
				}
				const lines = items.filter((item) => item.type === LINE);
				summary.textContent = `${plural(items.length, 'item', 'itens')} para importar · ${km(lines.reduce((sum, item) => sum + lengthOf(item.geom), 0))} de rota`;
				save.disabled = !items.length;
			};
			const close = () => { this.preview.remove(); this.mode = 'view'; this.panel.hidden = true; };
			this.enter('import', 'import', close);
			const save = button('Importar', async () => {
				save.disabled = cancel.disabled = true;
				this.leave = null;
				const items = chosen(), created = [], known = this.layers.length;
				let layerid = null;
				try {
					layerid = await layer.get();
					await this.saveBatches(items.map((item) => ({...item, layerid, links: []})), (done) => { summary.textContent = `Gravando ${done} de ${items.length}…`; }, created);
					close();
					await this.load();
					this.fit(created);
					this.message(`${plural(created.length, 'item importado', 'itens importados')}.`);
				}
				catch (e) {
					// Desfaz o que entrou, para não ficar importação pela metade.
					try {
						if (this.layers.length > known && layerid) {
							await this.edit('delete_layer', {layerid});
						}
						else if (created.length) await this.edit('delete_objects', {objectids: created});
						this.message('Nada foi importado: ' + e.message, true);
					}
					catch (undo) { this.message(`A importação parou no meio: ${e.message} Confira a camada criada.`, true); }
					close();
					await this.load();
				}
			}, '');
			const cancel = button('Cancelar', close);
			const check = (label, checked, change, title = '') => {
				const box = el('input', {type: 'checkbox', class: 'bb-check', checked, onchange: () => { change(box.checked); refresh(); }});
				return el('label', {class: 'bb-inline', title}, box, label);
			};
			this.showPanel('Importar ' + data.name, [
				summary,
				this.field('Gravar em', layer.node),
				el('h5', {}, 'O que trazer'),
				...[[LINE, 'Rotas'], [POINT, 'Pontos'], [AREA, 'Áreas']].filter(([type]) => total(type))
					.map(([type, label]) => check(`${label} (${total(type)})`, true, (value) => { types[type] = value; })),
				groups.size > 1 && el('h5', {}, 'Pastas'),
				groups.size > 1 && el('div', {class: 'bb-folders'}, [...groups].map(([name, items]) =>
					check(`${name ? lastFolder(name) : 'Fora de pasta'} (${items.length})`, true, (value) => { value ? on.add(name) : on.delete(name); }, name))),
				data.links > 0 && el('p', {class: 'bb-muted'}, `${plural(data.links, 'link', 'links')} para outros mapas ficaram de fora.`),
				data.skipped > 0 && el('p', {class: 'bb-muted'}, `${plural(data.skipped, 'item sem desenho ficou', 'itens sem desenho ficaram')} de fora.`),
				el('div', {class: 'bb-actions'}, save, cancel)
			].filter(Boolean), close);
			refresh();
			const bounds = L.latLngBounds(data.items.flatMap((item) => item.type === POINT ? [item.geom] : item.geom.flat()));
			this.map.fitBounds(bounds, {padding: [40, 40], maxZoom: 16, animate: false});
		}
	}

	window.BackboneMap = BackboneMap;
	window.BackboneMapKml = Kml;
})();
