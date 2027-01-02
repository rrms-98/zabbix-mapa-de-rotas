<?php

namespace Modules\BackboneMap\Includes;

use Exception;

/**
 * Tabelas do módulo (bbmap_*), no mesmo banco do Zabbix mas fora do esquema dele.
 */
class Store {

	public const TYPE_LINE = 0;
	public const TYPE_POINT = 1;
	public const TYPE_AREA = 2;
	public const TYPE_SERVICE = 3;

	public const ROLES = ['status', 'in', 'out', 'speed', 'rx', 'tx'];

	private const MAX_POINTS = 200000;
	private const MAX_LINKS = 20;
	private const MAX_SITES = 60;
	private const MAX_HOSTS = 60;
	private const MAX_RACKS = 8;
	private const MAX_PIECES = 240;
	private const MAX_PATHS = 16;

	private const ANIMATION = [
		'up' => ['none', 'dots', 'arrows', 'dash', 'glow'],
		'speed' => ['slow', 'normal', 'fast', 'traffic'],
		'dir' => ['ab', 'ba', 'both'],
		'size' => [1, 2, 3],
		'down' => ['none', 'blink', 'pulse', 'rings', 'dash'],
		'down_speed' => ['slow', 'normal', 'fast'],
		'unlinked' => [false, true]
	];

	private const SOUNDS = ['none', 'ship', 'boss', 'gameover', 'explosion', 'hit', 'laser', 'coin', 'powerup', 'stage', 'blip'];

	public static function ensureTables(): void {
		global $DB;

		$text = $DB['TYPE'] === ZBX_DB_MYSQL ? 'LONGTEXT' : 'TEXT';

		DBexecute('CREATE TABLE IF NOT EXISTS bbmap_layer ('.
			'layerid BIGINT NOT NULL,name VARCHAR(255) NOT NULL,visible INTEGER DEFAULT 1 NOT NULL,PRIMARY KEY (layerid))'
		);
		DBexecute('CREATE TABLE IF NOT EXISTS bbmap_object ('.
			'objectid BIGINT NOT NULL,layerid BIGINT NOT NULL,type INTEGER NOT NULL,name VARCHAR(255) NOT NULL,'.
			'grp VARCHAR(255) NOT NULL,descr '.$text.' NOT NULL,color VARCHAR(7) NOT NULL,width INTEGER NOT NULL,'.
			'hostid BIGINT NULL,length_m BIGINT NOT NULL,geom '.$text.' NOT NULL,links '.$text.' NOT NULL,'.
			'PRIMARY KEY (objectid))'
		);
		DBexecute('CREATE TABLE IF NOT EXISTS bbmap_config ('.
			'name VARCHAR(64) NOT NULL,value '.$text.' NOT NULL,PRIMARY KEY (name))'
		);
	}

	public static function getLayers(): array {
		return DBfetchArray(DBselect('SELECT layerid,name,visible FROM bbmap_layer ORDER BY name,layerid'));
	}

	public static function getObjects(bool $with_geom = true): array {
		$objects = [];
		$fields = $with_geom
			? 'objectid,layerid,type,name,grp,descr,color,width,hostid,length_m,geom,links'
			: 'objectid,type,hostid,links';
		$cursor = DBselect('SELECT '.$fields.' FROM bbmap_object ORDER BY name,objectid');

		while ($row = DBfetch($cursor, false)) {
			$row['links'] = json_decode($row['links'], true) ?: [];

			if ($with_geom) {
				$row['geom'] = json_decode($row['geom'], true) ?: [];
			}

			$objects[$row['objectid']] = $row;
		}

		return $objects;
	}

	public static function getLinks(string $objectid): array {
		$row = DBfetch(DBselect('SELECT links FROM bbmap_object WHERE objectid='.self::id($objectid)), false);

		return $row ? json_decode($row['links'], true) ?: [] : [];
	}

	/**
	 * Dados extras das rotas: comprimento da fibra e rompimento marcado. Ficam em bbmap_config, um registro por rota.
	 */
	public static function getInfos(): array {
		$result = [];
		$cursor = DBselect('SELECT name,value FROM bbmap_config WHERE name LIKE '.zbx_dbstr('route:%'));

		while ($row = DBfetch($cursor, false)) {
			$result[substr($row['name'], 6)] = json_decode($row['value'], true) ?: [];
		}

		return $result;
	}

	/**
	 * Muda só os campos recebidos; null apaga o campo.
	 */
	public static function saveInfo(string $objectid, $info): void {
		if (!is_array($info)) {
			throw new Exception('Dados da rota inválidos.');
		}

		$name = 'route:'.self::id($objectid);
		$result = self::getConfig($name) ?? [];

		if (array_key_exists('fiber_m', $info)) {
			if ($info['fiber_m'] !== null && (!is_numeric($info['fiber_m']) || $info['fiber_m'] < 1 || $info['fiber_m'] > 20000000)) {
				throw new Exception('Comprimento da fibra inválido.');
			}
			$result['fiber_m'] = $info['fiber_m'] === null ? null : (int) round($info['fiber_m']);
		}

		if (array_key_exists('fault', $info)) {
			$fault = $info['fault'];

			if ($fault !== null) {
				if (!is_array($fault) || !is_numeric($fault['dist_m'] ?? null) || $fault['dist_m'] < 0 || $fault['dist_m'] > 20000000
						|| !in_array($fault['from'] ?? null, ['start', 'end'], true)) {
					throw new Exception('Rompimento inválido.');
				}

				$fault = [
					'dist_m' => (int) round($fault['dist_m']),
					'from' => $fault['from'],
					'point' => self::point($fault['point'] ?? null),
					'time' => is_int($fault['time'] ?? null) ? $fault['time'] : time(),
					'user' => self::text($fault['user'] ?? '', 100)
				];
			}
			$result['fault'] = $fault;
		}

		if (array_key_exists('optic', $info)) {
			$result['optic'] = $info['optic'] === null ? null : self::optic($info['optic']);
		}

		// Ponto com mais de um equipamento: os que vêm depois do host principal, que fica na coluna hostid.
		if (array_key_exists('hosts', $info)) {
			$hosts = $info['hosts'] ?? [];

			if (!is_array($hosts) || count($hosts) >= self::MAX_HOSTS) {
				throw new Exception('Um local aceita até '.self::MAX_HOSTS.' equipamentos.');
			}
			$result['hosts'] = array_values(array_unique(array_map([self::class, 'id'], $hosts))) ?: null;
		}

		// Hosts dos sensores do local (temperatura, energia, bateria), que aparecem no resumo do rack.
		if (array_key_exists('env', $info)) {
			$env = $info['env'] ?? [];

			if (!is_array($env) || count($env) > 6) {
				throw new Exception('Um local aceita até 6 hosts de sensores.');
			}
			$result['env'] = array_values(array_unique(array_map([self::class, 'id'], $env))) ?: null;
		}

		// Posição de cada equipamento no rack: [hostid => U de baixo, ou 0 fora do rack].
		if (array_key_exists('rack', $info)) {
			$rack = $info['rack'] ?? [];

			if (!is_array($rack) || count($rack) > self::MAX_HOSTS) {
				throw new Exception('Posição no rack inválida.');
			}
			foreach ($rack as $hostid => $unit) {
				self::id($hostid);

				if (!is_int($unit) || $unit < 0 || $unit > 60) {
					throw new Exception('Posição no rack inválida.');
				}
			}
			$result['rack'] = $rack ?: null;
		}

		// Em que rack está cada equipamento: [hostid => id do rack]. Quem não está aqui fica no primeiro.
		if (array_key_exists('spot', $info)) {
			$spot = $info['spot'] ?? [];

			if (!is_array($spot) || count($spot) > self::MAX_HOSTS) {
				throw new Exception('Rack do equipamento inválido.');
			}
			foreach ($spot as $hostid => $rackid) {
				self::id($hostid);
				self::rackId($rackid);
			}
			$result['spot'] = $spot ?: null;
		}

		// Peças sem monitoramento do rack: DIO, patch panel, bandeja...
		if (array_key_exists('pieces', $info)) {
			$pieces = $info['pieces'] ?? [];

			if (!is_array($pieces) || count($pieces) > self::MAX_PIECES) {
				throw new Exception('Peças do rack inválidas.');
			}
			$result['pieces'] = array_map(static function($piece): array {
				if (!is_array($piece) || !is_string($piece['id'] ?? null) || !preg_match('/^[a-z0-9]{1,16}$/D', $piece['id'])
						|| !in_array($piece['type'] ?? null, ['dio', 'patch', 'cable', 'shelf', 'pdu', 'ups', 'blank'], true)
						|| !is_int($piece['size'] ?? null) || $piece['size'] < 1 || $piece['size'] > 10
						|| !is_int($piece['u'] ?? null) || $piece['u'] < 1 || $piece['u'] > 60) {
					throw new Exception('Peças do rack inválidas.');
				}

				return ['id' => $piece['id'], 'type' => $piece['type'], 'size' => $piece['size'], 'u' => $piece['u'],
					'name' => self::text($piece['name'] ?? '', 60)] + (empty($piece['rack']) ? [] : ['rack' => self::rackId($piece['rack'])]);
			}, array_values($pieces)) ?: null;
		}

		// Tipo do local.
		if (array_key_exists('place', $info)) {
			if ($info['place'] !== null && !in_array($info['place'], ['pop', 'dc', 'other'], true)) {
				throw new Exception('Tipo de local inválido.');
			}
			$result['place'] = $info['place'];
		}

		// O rack do ponto: tamanho, modelo, portas e laterais.
		if (array_key_exists('frame', $info)) {
			$result['frame'] = $info['frame'] === null ? null : self::frame($info['frame']);
		}

		// Os outros racks do local, na ordem em que aparecem.
		if (array_key_exists('racks', $info)) {
			$racks = $info['racks'] ?? [];

			if (!is_array($racks) || count($racks) >= self::MAX_RACKS) {
				throw new Exception('Um local aceita até '.self::MAX_RACKS.' racks.');
			}
			$racks = array_map(static fn($rack): array => ['id' => self::rackId($rack['id'] ?? null)] + self::frame($rack), array_values($racks));

			if (count(array_unique(array_column($racks, 'id'))) != count($racks)) {
				throw new Exception('Rack repetido.');
			}
			$result['racks'] = $racks ?: null;
		}

		// Serviço: tipo, número (VC ID, VRF) e o nome dos locais que não têm host.
		if (array_key_exists('kind', $info)) {
			if (!in_array($info['kind'], ['l2vc', 'vpls', 'vpn', 'trans'], true)) {
				throw new Exception('Tipo de serviço inválido.');
			}
			$result['kind'] = $info['kind'];
			$result['mesh'] = !empty($info['mesh']);
			$result['code'] = self::text($info['code'] ?? '', 60);
			$result['sites'] = array_map(static fn($site): string => self::text($site, 255),
				array_slice(array_values((array) ($info['sites'] ?? [])), 0, self::MAX_SITES + 1)
			);
		}

		$result = array_filter($result, static fn($value): bool => $value !== null);

		if ($result) {
			self::saveConfig($name, $result);
		}
		else {
			self::deleteInfo($objectid);
		}
	}

	private static function rackId($id): string {
		if (!is_string($id) || !preg_match('/^[a-z][a-z0-9]{0,15}$/D', $id)) {
			throw new Exception('Rack inválido.');
		}

		return $id;
	}

	/**
	 * Um rack: tamanho, modelo, portas, laterais e, se informado, o nome.
	 */
	private static function frame($frame): array {
		$doors = ['glass', 'mesh', 'none'];

		if (!is_array($frame) || !is_int($frame['size'] ?? null) || $frame['size'] < 4 || $frame['size'] > 60
				|| !in_array($frame['kind'] ?? null, ['closed', 'open'], true)
				|| !in_array($frame['front'] ?? null, $doors, true) || !in_array($frame['back'] ?? null, $doors, true)
				|| !is_bool($frame['sides'] ?? null)) {
			throw new Exception('Rack inválido.');
		}
		$name = self::text($frame['name'] ?? '', 40);

		return array_intersect_key($frame, array_flip(['size', 'kind', 'front', 'back', 'sides'])) + ($name === '' ? [] : ['name' => $name]);
	}

	/**
	 * Conta da potência esperada: comprimento de onda, perdas em dB e, se informados, TX e sensibilidade em dBm.
	 * "splices" nulo é a quantidade calculada pela distância.
	 */
	private static function optic($optic): array {
		if (!is_array($optic) || !in_array((string) ($optic['wave'] ?? ''), ['1310', '1550'], true)) {
			throw new Exception('Potência esperada inválida.');
		}

		$result = ['wave' => (string) $optic['wave']];
		$limits = ['att' => [0, 10, false], 'splices' => [0, 10000, true], 'splice_db' => [0, 10, false], 'connectors' => [0, 1000, false],
			'connector_db' => [0, 10, false], 'extra' => [0, 100, false], 'gain' => [0, 100, false],
			'sens' => [-60, 30, true], 'tx_a' => [-60, 30, true], 'tx_b' => [-60, 30, true]
		];

		foreach ($limits as $name => [$min, $max, $optional]) {
			$value = $optic[$name] ?? null;

			if ($value === null && $optional) {
				$result[$name] = null;
				continue;
			}
			if (!is_numeric($value) || $value < $min || $value > $max) {
				throw new Exception('Potência esperada: há um valor fora do limite.');
			}
			$result[$name] = round((float) $value, 3);
		}

		return $result;
	}

	private static function deleteInfo(string $objectid): void {
		self::exec('DELETE FROM bbmap_config WHERE name='.zbx_dbstr('route:'.self::id($objectid)));
	}

	/**
	 * Enlaces protegidos (LAG): a porta agregada, opcional, e os caminhos por onde a entrega passa. Um registro por
	 * enlace em bbmap_config. O par de portas de um caminho é guardado pela porta, porque a posição dele na rota muda.
	 */
	public static function getGroups(): array {
		$result = [];
		$cursor = DBselect('SELECT name,value FROM bbmap_config WHERE name LIKE '.zbx_dbstr('lag:%'));

		while ($row = DBfetch($cursor, false)) {
			$result[substr($row['name'], 4)] = json_decode($row['value'], true);
		}

		return array_filter($result);
	}

	/** Pares de portas da rota usados por este trecho do caminho: [posição => par]. Sem par escolhido, usa todos. */
	public static function memberLinks(array $member, array $links): array {
		if (!isset($member['pair'])) {
			return $links;
		}

		foreach ($links as $index => $link) {
			foreach ($link as $end) {
				if ($end['hostid'] == $member['pair']['hostid'] && $end['port'] === $member['pair']['port']) {
					return [$index => $link];
				}
			}
		}

		return [];
	}

	public static function saveGroup(?string $groupid, array $group): string {
		$groups = self::getGroups();

		if ($groupid !== null && !isset($groups[$groupid])) {
			throw new Exception('Este enlace foi apagado por outra pessoa. Recarregue a página.');
		}

		$name = self::text($group['name'] ?? '', 255);

		if ($name === '') {
			throw new Exception('Dê um nome para o enlace.');
		}

		$paths = [];

		foreach ((array) ($group['paths'] ?? []) as $path) {
			$members = [];

			foreach ((array) $path as $member) {
				$route = self::id($member['route'] ?? '');
				$row = DBfetch(DBselect('SELECT type,links FROM bbmap_object WHERE objectid='.$route), false);

				if (!$row || $row['type'] != self::TYPE_LINE) {
					throw new Exception('Uma das rotas não existe mais. Recarregue a página.');
				}

				$clean = ['route' => $route];

				if (isset($member['pair'])) {
					$link = (json_decode($row['links'], true) ?: [])[(int) $member['pair']] ?? null;

					if ($link === null) {
						throw new Exception('Escolha de novo as portas de um dos caminhos.');
					}

					$clean['pair'] = array_intersect_key($link['a'] ?? $link['b'], ['hostid' => true, 'port' => true]);
				}

				$members[] = $clean;
			}

			if ($members) {
				$paths[] = $members;
			}
		}

		if (count($paths) < 2 || count($paths) > self::MAX_PATHS || max(array_map('count', $paths)) > self::MAX_LINKS) {
			throw new Exception('O enlace precisa de 2 a '.self::MAX_PATHS.' caminhos.');
		}

		$links = self::links([(array) ($group['lag'] ?? [])], [$groupid === null ? [] : $groups[$groupid]['lag']]);
		$groupid ??= (string) (max([0, ...array_map('intval', array_keys($groups))]) + 1);
		self::saveConfig('lag:'.$groupid, ['name' => $name, 'lag' => $links[0] ?? [], 'paths' => $paths]);

		return $groupid;
	}

	public static function deleteGroup(string $groupid): void {
		self::exec('DELETE FROM bbmap_config WHERE name='.zbx_dbstr('lag:'.self::id($groupid)));
	}

	/** Modelo do equipamento de cada host, para o desenho 3D: [hostid => modelo]. */
	public static function getDevices(): array {
		$result = [];
		$cursor = DBselect('SELECT name,value FROM bbmap_config WHERE name LIKE '.zbx_dbstr('device:%'));

		while ($row = DBfetch($cursor, false)) {
			$result[substr($row['name'], 7)] = json_decode($row['value'], true)['model'] ?? null;
		}

		return array_filter($result);
	}

	/** Tipo das fontes escolhido à mão: ["unidade:peça" => "ac" ou "dc"]. */
	public static function getSupply(string $hostid): array {
		return (array) (self::getConfig('device:'.self::id($hostid))['supply'] ?? []);
	}

	/** Sem $supply, mantém o tipo das fontes que já estava gravado. */
	public static function saveDevice(string $hostid, $model, $supply = null): void {
		if (!is_string($model) || !preg_match('/^[A-Za-z0-9-]{1,60}$/', $model)) {
			throw new Exception('Modelo inválido.');
		}

		if ($supply === null) {
			$supply = self::getSupply($hostid);
		}

		if (!is_array($supply) || count($supply) > 40) {
			throw new Exception('Tipo de fonte inválido.');
		}

		foreach ($supply as $part => $kind) {
			if (!preg_match('/^[0-9]{1,3}:power[0-9]{1,2}$/', (string) $part) || !in_array($kind, ['ac', 'dc'], true)) {
				throw new Exception('Tipo de fonte inválido.');
			}
		}

		self::saveConfig('device:'.self::id($hostid), ['model' => $model] + ($supply ? ['supply' => $supply] : []));
	}

	/** Troca rotas dentro dos enlaces protegidos, ou tira de lá as apagadas (sem "to"). */
	public static function moveRoutes(array $objectids, ?string $to = null): void {
		foreach (self::getGroups() as $groupid => $group) {
			$paths = [];

			foreach ($group['paths'] as $path) {
				$members = [];

				foreach ($path as $member) {
					if (in_array($member['route'], $objectids)) {
						if ($to === null) {
							continue;
						}
						$member['route'] = $to;
					}
					if (!in_array($member, $members)) {
						$members[] = $member;
					}
				}

				if ($members) {
					$paths[] = $members;
				}
			}

			if (!$paths) {
				self::deleteGroup((string) $groupid);
			}
			elseif ($paths !== $group['paths']) {
				self::saveConfig('lag:'.$groupid, ['paths' => $paths] + $group);
			}
		}
	}

	/**
	 * Grava a potência RX normal de várias portas, sem tocar no resto da rota.
	 */
	public static function saveRefs($refs): int {
		if (!is_array($refs) || count($refs) > 2000) {
			throw new Exception('Referências inválidas.');
		}

		$count = 0;
		$by_object = [];
		foreach ($refs as $ref) {
			$by_object[self::id($ref['objectid'] ?? '')][] = $ref;
		}

		foreach ($by_object as $objectid => $list) {
			$links = self::getLinks((string) $objectid);

			foreach ($list as $ref) {
				$index = (int) ($ref['index'] ?? -1);
				$side = ($ref['side'] ?? '') === 'b' ? 'b' : 'a';

				if (isset($links[$index][$side]['keys']['rx'])) {
					$links[$index][$side]['ref'] = self::ref($ref);
					$count++;
				}
			}

			self::exec('UPDATE bbmap_object SET links='.zbx_dbstr(json_encode($links)).' WHERE objectid='.$objectid);
		}

		return $count;
	}

	/** Potência normal (dBm) e quantos dB ela pode cair antes do aviso. */
	private static function ref($ref): array {
		if (!is_array($ref) || !is_numeric($ref['rx'] ?? null) || $ref['rx'] < -60 || $ref['rx'] > 30
				|| !is_numeric($ref['drop'] ?? null) || $ref['drop'] < 0.5 || $ref['drop'] > 20) {
			throw new Exception('Potência normal inválida.');
		}

		return ['rx' => round((float) $ref['rx'], 1), 'drop' => round((float) $ref['drop'], 1)];
	}

	/**
	 * Configuração geral gravada, ou null enquanto ninguém mudou a de fábrica.
	 */
	public static function getConfig(string $name): ?array {
		$row = DBfetch(DBselect('SELECT value FROM bbmap_config WHERE name='.zbx_dbstr($name)));

		return $row ? json_decode($row['value'], true) : null;
	}

	private static function saveConfig(string $name, array $value): void {
		self::exec('DELETE FROM bbmap_config WHERE name='.zbx_dbstr($name));
		self::exec('INSERT INTO bbmap_config (name,value) VALUES ('.zbx_dbstr($name).','.zbx_dbstr(json_encode($value)).')');
	}

	public static function saveAnimation($animation): void {
		if (!is_array($animation)) {
			throw new Exception('Opção de animação inválida.');
		}

		// Página aberta antes de uma atualização pode não mandar as opções novas: mantém o valor atual delas.
		self::saveConfig('animation',
			self::animation($animation + (self::getConfig('animation') ?? []) + ['unlinked' => false])
		);
	}

	public static function saveSound($sound): void {
		$result = [];

		// Página aberta antes de uma atualização não manda o som das entregas protegidas.
		if (is_array($sound)) {
			$sound += ['lag' => self::getConfig('sound')['lag'] ?? 'boss'];
		}

		foreach (['down', 'back', 'high', 'lag'] as $event) {
			if (!is_array($sound) || !in_array($sound[$event] ?? null, self::SOUNDS, true)) {
				throw new Exception('Opção de som inválida.');
			}

			$result[$event] = $sound[$event];
		}

		if (!in_array($sound['repeat'] ?? null, [0, 30, 60, 300], true)) {
			throw new Exception('Repetição do som inválida.');
		}

		self::saveConfig('sound', $result + ['repeat' => $sound['repeat']]);
	}

	private static function animation($animation): array {
		$result = [];

		foreach (self::ANIMATION as $field => $allowed) {
			if (!is_array($animation) || !in_array($animation[$field] ?? null, $allowed, true)) {
				throw new Exception('Opção de animação inválida.');
			}

			$result[$field] = $animation[$field];
		}

		if (!is_string($animation['color'] ?? null) || !preg_match('/^#[0-9a-f]{6}$/i', $animation['color'])) {
			throw new Exception('Cor da animação inválida.');
		}

		return $result + ['color' => strtolower($animation['color'])];
	}

	private static function nextId(string $table, string $field): int {
		$row = DBfetch(DBselect('SELECT MAX('.$field.') AS maxid FROM '.$table));

		return $row && $row['maxid'] ? (int) $row['maxid'] + 1 : 1;
	}

	private static function layerExists(string $layerid): bool {
		return (bool) DBfetch(DBselect('SELECT layerid FROM bbmap_layer WHERE layerid='.self::id($layerid)));
	}

	public static function saveLayer(?string $layerid, string $name, bool $visible = true): string {
		$name = self::text($name, 255);

		if ($name === '') {
			throw new Exception('Dê um nome para a camada.');
		}

		if ($layerid === null) {
			$layerid = (string) self::nextId('bbmap_layer', 'layerid');
			self::exec('INSERT INTO bbmap_layer (layerid,name,visible) VALUES ('.$layerid.','.zbx_dbstr($name).','.(int) $visible.')');
		}
		else {
			self::exec('UPDATE bbmap_layer SET name='.zbx_dbstr($name).',visible='.(int) $visible.' WHERE layerid='.self::id($layerid));
		}

		return $layerid;
	}

	public static function deleteLayer(string $layerid): void {
		$objects = DBfetchArray(DBselect('SELECT objectid FROM bbmap_object WHERE layerid='.self::id($layerid)));
		self::deleteObjects(array_column($objects, 'objectid'));
		self::exec('DELETE FROM bbmap_layer WHERE layerid='.self::id($layerid));
	}

	public static function deleteObjects(array $objectids): void {
		foreach ($objectids as $objectid) {
			self::exec('DELETE FROM bbmap_object WHERE objectid='.self::id($objectid));
			// O número pode ser reaproveitado por uma rota nova.
			self::deleteInfo((string) $objectid);
		}

		if ($objectids) {
			self::moveRoutes($objectids);
		}
	}

	/**
	 * Grava objetos na camada. Objetos sem objectid são criados.
	 */
	public static function saveObjects(array $objects): array {
		$ids = [];
		$next = null;

		foreach ($objects as $object) {
			if (!is_array($object)) {
				throw new Exception('Objeto inválido.');
			}

			$type = (int) ($object['type'] ?? -1);
			// Serviço não pertence a camada: tem os próprios botões de ligar e desligar.
			$layerid = $type == self::TYPE_SERVICE ? '0' : self::id($object['layerid'] ?? '');

			if ($type != self::TYPE_SERVICE && !self::layerExists($layerid)) {
				throw new Exception('A camada não existe mais. Recarregue a página.');
			}

			$objectid = isset($object['objectid']) ? self::id($object['objectid']) : null;
			$old_links = [];

			if ($objectid !== null) {
				$row = DBfetch(DBselect('SELECT links FROM bbmap_object WHERE objectid='.$objectid), false);

				if (!$row) {
					throw new Exception('Este item foi apagado por outra pessoa. Recarregue a página.');
				}

				$old_links = json_decode($row['links'], true) ?: [];
			}

			if (!in_array($type, [self::TYPE_LINE, self::TYPE_POINT, self::TYPE_AREA, self::TYPE_SERVICE], true)) {
				throw new Exception('Tipo de objeto inválido.');
			}

			$geom = self::geometry($type, $object['geom'] ?? null);
			$color = is_string($object['color'] ?? null) && preg_match('/^#[0-9a-f]{6}$/i', $object['color'])
				? strtolower($object['color'])
				: '#2774a4';
			$values = [
				'layerid' => $layerid,
				'type' => $type,
				'name' => zbx_dbstr(self::text($object['name'] ?? '', 255) ?: 'Sem nome'),
				'grp' => zbx_dbstr(self::text($object['grp'] ?? '', 255)),
				'descr' => zbx_dbstr(self::text($object['descr'] ?? '', 4000)),
				'color' => zbx_dbstr($color),
				'width' => max(1, min(12, (int) ($object['width'] ?? 4))),
				'hostid' => empty($object['hostid']) ? 'NULL' : self::id($object['hostid']),
				'length_m' => $type == self::TYPE_LINE ? self::length($geom) : 0,
				'geom' => zbx_dbstr(json_encode($geom)),
				'links' => zbx_dbstr(json_encode(
					$type == self::TYPE_LINE || $type == self::TYPE_SERVICE
						? self::links($object['links'] ?? [], $old_links, $type == self::TYPE_SERVICE ? count($geom) : null)
						: []
				))
			];

			if ($objectid === null) {
				$next = $next === null ? self::nextId('bbmap_object', 'objectid') : $next + 1;
				$objectid = (string) $next;
				self::exec('INSERT INTO bbmap_object (objectid,'.implode(',', array_keys($values)).')'.
					' VALUES ('.$objectid.','.implode(',', $values).')'
				);
			}
			else {
				$set = [];
				foreach ($values as $field => $value) {
					$set[] = $field.'='.$value;
				}
				self::exec('UPDATE bbmap_object SET '.implode(',', $set).' WHERE objectid='.$objectid);
			}

			if (isset($object['info'])) {
				self::saveInfo($objectid, $object['info']);
			}

			$ids[] = $objectid;
		}

		return $ids;
	}

	/**
	 * Linha: [[[lat, lng], ...], ...] (vários trechos). Área: igual, um anel por item. Ponto: [lat, lng].
	 */
	private static function geometry(int $type, $geom): array {
		if (!is_array($geom)) {
			throw new Exception('Desenho vazio.');
		}

		if ($type == self::TYPE_POINT) {
			return self::point($geom);
		}

		// Serviço: um trecho reto [principal, local] para cada local. A curva é feita na tela.
		if ($type == self::TYPE_SERVICE) {
			if (!$geom || count($geom) > self::MAX_SITES) {
				throw new Exception('O serviço precisa de 2 a '.(self::MAX_SITES + 1).' locais.');
			}

			return array_map(static fn($part): array => [self::point($part[0] ?? null), self::point($part[1] ?? null)], array_values($geom));
		}

		$min = $type == self::TYPE_LINE ? 2 : 3;
		$total = 0;
		$result = [];

		foreach ($geom as $part) {
			if (!is_array($part) || count($part) < $min) {
				continue;
			}

			$total += count($part);

			if ($total > self::MAX_POINTS) {
				throw new Exception('Desenho grande demais (mais de '.self::MAX_POINTS.' pontos).');
			}

			$result[] = array_map([self::class, 'point'], array_values($part));
		}

		if (!$result) {
			throw new Exception($type == self::TYPE_LINE ? 'A rota precisa de pelo menos 2 pontos.' : 'A área precisa de pelo menos 3 pontos.');
		}

		return $result;
	}

	private static function point($point): array {
		if (!is_array($point) || !isset($point[0], $point[1]) || !is_numeric($point[0]) || !is_numeric($point[1])
				|| abs($point[0]) > 90 || abs($point[1]) > 180) {
			throw new Exception('Coordenada inválida.');
		}

		return [round((float) $point[0], 6), round((float) $point[1], 6)];
	}

	private static function length(array $parts): int {
		$meters = 0;

		foreach ($parts as $part) {
			for ($i = 1, $count = count($part); $i < $count; $i++) {
				[$lat1, $lng1] = array_map('deg2rad', $part[$i - 1]);
				[$lat2, $lng2] = array_map('deg2rad', $part[$i]);
				$h = sin(($lat2 - $lat1) / 2) ** 2 + cos($lat1) * cos($lat2) * sin(($lng2 - $lng1) / 2) ** 2;
				$meters += 12742000 * asin(min(1, sqrt($h)));
			}
		}

		return (int) round($meters);
	}

	/**
	 * Cada vínculo tem os lados a e b. Lado com "keep" é de um host que o usuário não vê: mantém o que já estava gravado.
	 */
	private static function links($links, array $old_links, ?int $sites = null): array {
		$result = [];

		// Em serviço cada posição é um local, mesmo sem porta.
		if ($sites !== null && is_array($links)) {
			$links = array_slice(array_pad(array_values($links), $sites, []), 0, $sites);
		}

		if (!is_array($links) || ($sites === null && count($links) > self::MAX_LINKS)) {
			throw new Exception('Vínculos inválidos (máximo de '.self::MAX_LINKS.' por rota).');
		}

		foreach ($links as $link) {
			$clean = [];

			foreach (['a', 'b'] as $side) {
				$end = $link[$side] ?? null;

				if (!is_array($end)) {
					continue;
				}

				if (isset($end['keep'])) {
					$old = $old_links[(int) $end['keep']][$side] ?? null;

					if ($old !== null) {
						$clean[$side] = $old;
					}

					continue;
				}

				$keys = [];
				foreach (self::ROLES as $role) {
					if (isset($end['keys'][$role]) && is_string($end['keys'][$role]) && $end['keys'][$role] !== '') {
						$keys[$role] = mb_substr($end['keys'][$role], 0, 2048);
					}
				}

				if ($keys) {
					$clean[$side] = [
						'hostid' => self::id($end['hostid'] ?? ''),
						'port' => self::text($end['port'] ?? '', 255),
						'keys' => $keys
					];

					if (isset($end['ref'], $keys['rx'])) {
						$clean[$side]['ref'] = self::ref($end['ref']);
					}
				}
			}

			if ($clean || $sites !== null) {
				$result[] = $clean;
			}
		}

		return $result;
	}

	public static function id($value): string {
		if ((!is_string($value) && !is_int($value)) || !preg_match('/^[0-9]{1,19}$/', (string) $value)) {
			throw new Exception('Identificador inválido.');
		}

		return (string) $value;
	}

	private static function text($value, int $length): string {
		$value = is_scalar($value) ? (string) $value : '';
		$value = mb_convert_encoding($value, 'UTF-8', 'UTF-8');

		return trim(mb_substr(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $value), 0, $length));
	}

	private static function exec(string $sql): void {
		if (!DBexecute($sql)) {
			throw new Exception('Falha ao gravar no banco.');
		}
	}
}
