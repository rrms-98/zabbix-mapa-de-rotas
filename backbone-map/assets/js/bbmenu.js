'use strict';

/* Controles do painel: menu suspenso, botões lado a lado, cartões e paleta de cores. */
(function () {
	const make = (tag, cls, text) => {
		const node = document.createElement(tag);
		if (cls) node.className = cls;
		if (text !== undefined) node.textContent = text;
		return node;
	};
	const ARROW = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 8l4.5 4.5L14.5 8"/></svg>';
	const CHECK = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
	const SEARCH_FROM = 12; // com mais opções que isso, o menu ganha uma busca
	const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
	let ids = 0, current = null;

	/*
	 * Troca a aparência de um <select>, que continua guardando o valor e avisando em "change".
	 * play(valor): mostra um botão para ouvir em cada opção. Opção com data-swatch ganha uma amostra de cor.
	 */
	const menu = (select, {label = '', play = null} = {}) => {
		const box = make('div', 'bb-menu'), open = make('button', 'bb-menu-open'), text = make('span', 'bb-menu-text'), arrow = make('span', 'bb-svg');
		const key = 'bb-menu-' + ++ids;
		arrow.innerHTML = ARROW;
		open.type = 'button';
		open.id = key;
		open.setAttribute('aria-haspopup', 'listbox');
		open.setAttribute('aria-expanded', 'false');
		open.append(text, arrow);
		select.hidden = true;
		box.append(open, select);

		const swatch = (option) => {
			if (!option?.dataset.swatch) return [];
			const node = make('i', 'bb-swatch');
			node.style.background = option.dataset.swatch;
			return [node];
		};
		const sync = () => {
			const option = select.selectedOptions[0];
			text.replaceChildren(...swatch(option), option ? option.textContent : '');
			open.title = option ? option.textContent : ''; // nome comprido aparece cortado
			open.disabled = select.disabled;
			if (label) open.setAttribute('aria-label', `${label}: ${option ? option.textContent : ''}`);
		};
		// Quem muda o valor pelo código também atualiza o texto do botão.
		const own = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
		Object.defineProperty(select, 'value', {get() { return own.get.call(this); }, set(value) { own.set.call(this, value); sync(); }});
		new MutationObserver(sync).observe(select, {childList: true, subtree: true, attributes: true});
		select.addEventListener('change', sync);
		sync();

		const show = () => {
			current?.close();
			const root = box.closest('#bbmap'), pop = make('div', 'bb-menu-pop'), list = make('div', 'bb-menu-list');
			const options = [...select.options], rows = [];
			let active = -1, search = null, typed = '', typing;
			list.id = key + '-list';
			list.setAttribute('role', 'listbox');
			list.tabIndex = -1;

			const mark = (index, scroll = true) => {
				rows[active]?.classList.remove('bb-active');
				active = index;
				rows[active]?.classList.add('bb-active');
				if (rows[active]) {
					(search || list).setAttribute('aria-activedescendant', rows[active].id);
					if (scroll) rows[active].scrollIntoView({block: 'nearest'});
				}
			};
			const usable = (index) => rows[index] && !rows[index].hidden && !options[index].disabled;
			const move = (from, step) => {
				for (let i = from; i >= 0 && i < rows.length; i += step) if (usable(i)) return mark(i);
			};
			const close = (focus = false) => {
				if (current !== self) return;
				current = null;
				pop.remove();
				open.setAttribute('aria-expanded', 'false');
				document.removeEventListener('pointerdown', outside, true);
				document.removeEventListener('scroll', scrolled, true);
				window.removeEventListener('resize', scrolled);
				if (focus) open.focus();
			};
			const pick = (index) => {
				if (!usable(index)) return;
				const changed = select.value !== options[index].value;
				select.value = options[index].value;
				close(true);
				if (changed) select.dispatchEvent(new Event('change', {bubbles: true}));
			};
			const outside = (e) => { if (!pop.contains(e.target) && !open.contains(e.target)) close(); };
			const scrolled = (e) => { if (!(e.target instanceof Node && pop.contains(e.target))) close(); };
			const self = {close, box};

			options.forEach((option, index) => {
				const row = make('div', 'bb-menu-row'), check = make('span', 'bb-svg bb-menu-check');
				row.id = `${key}-${index}`;
				row.setAttribute('role', 'option');
				row.setAttribute('aria-selected', String(option.selected));
				if (option.disabled) row.setAttribute('aria-disabled', 'true');
				check.innerHTML = CHECK;
				row.append(...swatch(option), make('span', 'bb-menu-label', option.textContent), check);
				if (play && option.value !== 'none') {
					const listen = make('span', 'bb-menu-play', '▶');
					listen.title = 'Ouvir';
					listen.addEventListener('click', (e) => { e.stopPropagation(); play(option.value); });
					row.append(listen);
				}
				row.addEventListener('click', () => pick(index));
				row.addEventListener('pointermove', () => active !== index && usable(index) && mark(index, false));
				rows.push(row);
			});
			list.append(...rows);

			if (options.length > SEARCH_FROM) {
				search = make('input', 'bb-menu-search');
				search.type = 'text';
				search.placeholder = 'Buscar';
				search.setAttribute('role', 'combobox');
				search.setAttribute('aria-expanded', 'true');
				search.setAttribute('aria-controls', list.id);
				search.setAttribute('aria-label', 'Buscar opção');
				const empty = make('div', 'bb-note', 'Nada encontrado.');
				empty.hidden = true;
				list.append(empty);
				search.addEventListener('input', () => {
					const wanted = plain(search.value.trim());
					rows.forEach((row, i) => { row.hidden = !plain(options[i].textContent).includes(wanted); });
					empty.hidden = rows.some((row) => !row.hidden);
					mark(-1);
					move(0, 1);
				});
				pop.append(search);
			}
			pop.append(list);

			pop.addEventListener('keydown', (e) => {
				e.stopPropagation();
				if (e.key === 'ArrowDown') move(active + 1, 1);
				else if (e.key === 'ArrowUp') move(active < 0 ? rows.length - 1 : active - 1, -1);
				else if (e.key === 'Home' && !search) move(0, 1);
				else if (e.key === 'End' && !search) move(rows.length - 1, -1);
				else if (e.key === 'Enter' || (e.key === ' ' && !search)) pick(active);
				else if (e.key === 'Escape') close(true);
				else if (e.key === 'Tab') { close(true); return; }
				else if (!search && e.key.length === 1) {
					clearTimeout(typing);
					typing = setTimeout(() => { typed = ''; }, 700);
					typed += plain(e.key);
					const found = options.findIndex((option, i) => usable(i) && plain(option.textContent).startsWith(typed));
					if (found >= 0) mark(found);
				}
				else return;
				e.preventDefault();
			});

			// Fica fora do painel, que tem rolagem e cortaria a lista. Abre para cima quando falta espaço embaixo.
			root.append(pop);
			const area = root.getBoundingClientRect(), at = open.getBoundingClientRect();
			const width = Math.min(Math.max(at.width, 190), area.width - 16);
			const below = area.bottom - at.bottom - 12, above = at.top - area.top - 12;
			const up = below < Math.min(pop.scrollHeight, 300) && above > below;
			pop.style.width = width + 'px';
			pop.style.maxHeight = Math.min(300, up ? above : below) + 'px';
			pop.style.left = Math.max(8, Math.min(at.left - area.left, area.width - width - 8)) + 'px';
			pop.style[up ? 'bottom' : 'top'] = (up ? area.bottom - at.top + 4 : at.bottom - area.top + 4) + 'px';

			current = self;
			open.setAttribute('aria-expanded', 'true');
			open.setAttribute('aria-controls', list.id);
			document.addEventListener('pointerdown', outside, true);
			(search || list).focus({preventScroll: true});
			document.addEventListener('scroll', scrolled, true);
			window.addEventListener('resize', scrolled);
			mark(select.selectedIndex);
		};
		open.addEventListener('click', () => current?.box === box ? current.close(true) : show());
		open.addEventListener('keydown', (e) => {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(); }
		});
		return box;
	};

	/* Grupo em que só uma opção vale. options: {valor: {label, icon, node, title}}. */
	const choices = ({label, kind, options, value, onchange}) => {
		const group = make('div', 'bb-choices bb-' + kind), nodes = new Map();
		group.setAttribute('role', 'radiogroup');
		group.setAttribute('aria-label', label);
		group.set = (next) => {
			value = next;
			const found = nodes.has(value);
			[...nodes].forEach(([key, node], i) => {
				node.setAttribute('aria-checked', String(key === value));
				node.tabIndex = key === value || (!found && i === 0) ? 0 : -1;
			});
		};
		group.disable = (key, off) => { nodes.get(key).disabled = off; };
		for (const [key, value_] of Object.entries(options)) {
			const option = typeof value_ === 'string' ? {label: value_} : value_;
			const node = make('button', 'bb-choice-item');
			node.type = 'button';
			node.dataset.value = key;
			node.setAttribute('role', 'radio');
			if (option.title) { node.title = option.title; node.setAttribute('aria-label', option.title); }
			if (option.node) node.append(option.node);
			if (option.label) node.append(make('span', '', option.label));
			node.addEventListener('click', () => {
				if (key === value) return;
				group.set(key);
				onchange(key);
			});
			nodes.set(key, node);
			group.append(node);
		}
		group.addEventListener('keydown', (e) => {
			const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
			if (!step) return;
			e.preventDefault();
			const list = [...nodes.values()].filter((node) => !node.disabled);
			const next = list[(list.indexOf(document.activeElement) + step + list.length) % list.length];
			next.focus();
			next.click();
		});
		group.set(value);
		return group;
	};

	/* Cores prontas e, no fim, a cor livre. */
	const palette = ({label, colors, value, onchange = () => {}}) => {
		const box = make('div', 'bb-palette'), custom = make('input');
		custom.type = 'color';
		custom.value = value;
		custom.title = 'Outra cor';
		custom.setAttribute('aria-label', label + ': outra cor');
		const options = Object.fromEntries(Object.entries(colors).map(([color, title]) => {
			const node = make('i');
			node.style.background = color;
			return [color, {title, node}];
		}));
		const group = choices({label, kind: 'colors', options, value: value.toLowerCase(), onchange: (color) => { custom.value = color; onchange(color); }});
		custom.addEventListener('input', () => { group.set(custom.value); onchange(custom.value); });
		box.append(group, custom);
		Object.defineProperty(box, 'value', {get: () => custom.value});
		return box;
	};

	window.BbUi = {menu, choices, palette, closeMenu: () => current?.close()};
})();
