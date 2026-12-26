'use strict';

/* Arquivos (KMZ, planilha, backup) e conta da distância na rota. Nada aqui mexe na tela. */
(function () {
	const xml = (text) => String(text).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'})[c])
		.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
	// KML escreve a cor ao contrário: transparência, azul, verde, vermelho.
	const kmlColor = (color, alpha = 'ff') => alpha + color.slice(5, 7) + color.slice(3, 5) + color.slice(1, 3);
	const coords = (part) => part.map(([lat, lng]) => `${lng},${lat},0`).join(' ');

	const CRC = Uint32Array.from({length: 256}, (_, n) => {
		for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
		return n >>> 0;
	});
	const crc32 = (bytes) => {
		let crc = 0xffffffff;
		for (const byte of bytes) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
		return (crc ^ 0xffffffff) >>> 0;
	};

	/* ZIP com um arquivo só, compactado quando o navegador sabe fazer isso. */
	const zip = async (name, text) => {
		const raw = new TextEncoder().encode(text), title = new TextEncoder().encode(name);
		let data = raw, method = 0;
		try {
			data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
			method = 8;
		}
		catch (e) { data = raw; }
		const now = new Date();
		const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
		const date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
		const common = [[20, 2], [0x0800, 2], [method, 2], [time, 2], [date, 2], [crc32(raw), 4], [data.length, 4], [raw.length, 4], [title.length, 2], [0, 2]];
		const pack = (fields) => {
			const bytes = new Uint8Array(fields.reduce((sum, [, size]) => sum + size, 0)), view = new DataView(bytes.buffer);
			let at = 0;
			for (const [value, size] of fields) { size === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true); at += size; }
			return bytes;
		};
		const local = pack([[0x04034b50, 4], ...common]);
		const central = pack([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [0, 4]]);
		const start = local.length + title.length + data.length;
		const end = pack([[0x06054b50, 4], [0, 2], [0, 2], [1, 2], [1, 2], [central.length + title.length, 4], [start, 4], [0, 2]]);
		return new Blob([local, title, data, central, title, end], {type: 'application/vnd.google-earth.kmz'});
	};

	const placemark = (object) => {
		const {type, geom, color, width} = object;
		const style = type === 1 ? `<IconStyle><color>${kmlColor(color)}</color><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle>`
			: `<LineStyle><color>${kmlColor(color)}</color><width>${width}</width></LineStyle>` + (type === 2 ? `<PolyStyle><color>${kmlColor(color, '40')}</color></PolyStyle>` : '');
		const parts = type === 1 ? [`<Point><coordinates>${geom[1]},${geom[0]},0</coordinates></Point>`]
			: geom.map((part) => type === 0 ? `<LineString><tessellate>1</tessellate><coordinates>${coords(part)}</coordinates></LineString>`
				: `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coords(part)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`);
		return `<Placemark><name>${xml(object.name)}</name>${object.descr ? `<description>${xml(object.descr).replace(/\n/g, '&lt;br&gt;')}</description>` : ''}`
			+ `<Style>${style}</Style>${parts.length > 1 ? `<MultiGeometry>${parts.join('')}</MultiGeometry>` : parts[0]}</Placemark>`;
	};

	/* Camadas viram pastas, e as pastas do mapa ("A / B") viram pastas dentro delas. */
	const kml = (title, layers, objects) => {
		const folder = (name, inside) => `<Folder><name>${xml(name)}</name>${inside}</Folder>`;
		const tree = (items) => {
			const here = items.filter(({path}) => !path.length), names = new Map();
			for (const item of items) if (item.path.length) names.set(item.path[0], [...(names.get(item.path[0]) || []), {...item, path: item.path.slice(1)}]);
			return here.map(({object}) => placemark(object)).join('') + [...names].map(([name, inside]) => folder(name, tree(inside))).join('');
		};
		const inside = (layer) => tree(objects.filter((object) => object.layerid === layer.layerid)
			.map((object) => ({object, path: object.grp ? object.grp.split(' / ') : []})));
		return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>'
			+ `<name>${xml(title)}</name>${layers.length === 1 ? inside(layers[0]) : layers.map((layer) => folder(layer.name, inside(layer))).join('')}</Document></kml>`;
	};

	const save = (name, blob) => {
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = name.replace(/[\\/:*?"<>|]+/g, '-');
		document.body.append(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(link.href), 10000);
	};

	/* Planilha que o Excel em português abre direto. Texto que começa com sinal não vira fórmula. */
	const csv = (rows) => new Blob(['\ufeff' + rows.map((row) => row.map((value) => {
		const text = String(value ?? '');
		return `"${(typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
	}).join(';')).join('\r\n')], {type: 'text/csv;charset=utf-8'});

	/* Ponto a tantos metros de uma ponta, andando pelo traçado. "path" é o caminho até lá. */
	const locate = (parts, meters, from) => {
		const line = from === 'end' ? [...parts].reverse().map((part) => [...part].reverse()) : parts;
		const path = [];
		let left = Math.max(0, meters);
		for (const part of line) {
			const walked = [part[0]];
			path.push(walked);
			for (let i = 1; i < part.length; i++) {
				const step = L.latLng(part[i - 1]).distanceTo(part[i]);
				if (step >= left) {
					const share = step ? left / step : 0;
					const point = [0, 1].map((k) => +(part[i - 1][k] + (part[i][k] - part[i - 1][k]) * share).toFixed(6));
					walked.push(point);
					return {point, path, over: 0};
				}
				left -= step;
				walked.push(part[i]);
			}
		}
		const last = line[line.length - 1];
		return {point: last[last.length - 1], path, over: left};
	};

	window.BbFile = {
		kml, save, csv, locate,
		kmz: (title, layers, objects) => zip('doc.kml', kml(title, layers, objects))
	};
})();
