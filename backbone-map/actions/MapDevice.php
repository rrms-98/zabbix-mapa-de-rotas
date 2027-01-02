<?php

namespace Modules\BackboneMap\Actions;

use API;
use CSeverityHelper;
use Modules\BackboneMap\Includes\Store;

/**
 * Tudo o que o Zabbix sabe de um equipamento para o desenho 3D: portas, fontes, ventiladores e o modelo.
 */
class MapDevice extends Base {

	private const STALE_TRAFFIC = 900;
	private const STALE_STATUS = 86400;
	private const HIGH_UTILIZATION = 80;
	private const MAX_PARTS = 200;
	private const CARD_GONE = 180;
	private const MODULE_GONE = 900;
	private const MAX_ALERTS = 100;
	private const HISTORY_DAYS = 7;
	private const MAX_EVENTS = 500;
	private const MAX_RESOLVED = 30;
	private const BATTERY_AH = 100; // ZXESM R311
	private const LOAD_DAYS = 90;
	private const LOAD_HOURS = 10;

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['hostid' => 'required|db hosts.hostid', 'history' => 'in 0,1', 'load' => 'string']);

		if (!$ret) {
			$this->json(['error' => 'Parâmetros inválidos.']);
		}

		return $ret;
	}

	protected function doAction(): void {
		$hostid = $this->getInput('hostid');
		$hosts = API::Host()->get([
			'output' => ['hostid', 'name'],
			'selectInventory' => ['type', 'type_full', 'hardware', 'hardware_full', 'model', 'os', 'os_full'],
			'hostids' => $hostid
		]);

		if (!$hosts) {
			$this->json(['error' => 'Host sem acesso para o seu usuário.']);

			return;
		}

		$items = API::Item()->get([
			'output' => ['itemid', 'key_', 'name', 'units', 'value_type'],
			'selectTags' => ['tag', 'value'],
			'selectValueMap' => ['mappings'],
			'hostids' => $hostid,
			'filter' => ['status' => ITEM_STATUS_ACTIVE],
			'preservekeys' => true
		]);

		$ports = [];
		$parts = [];
		$battery = self::batteryItems($items);
		$power = self::powerItems($items);
		$texts = [];
		$optical = [];
		$cards = [];
		$pons = [];

		foreach ($items as $itemid => $item) {
			if (isset($battery[$itemid]) || isset($power[$itemid])) {
				continue;
			}
			// OLT Huawei: o que é de uma placa ou de uma PON, separado pelo slot e pela porta.
			if (preg_match('/^huawei\.board\.(status|mode|cpu|mem\.pused|flash\.pused|temp|power|power\.input)\[0\.(\d+)\]$/', $item['key_'], $match)) {
				$cards[(int) $match[2]][$match[1]] = $itemid;
				continue;
			}
			if (preg_match('/^huawei\.pon\.(onu\.\w+|laser|sfp\.(?:temp|class|bias|voltage))\[/', $item['key_'], $match)
					&& preg_match('~\b(\d+/\d+/\d+)\b~', $item['name'], $place)) {
				$pons['PON '.$place[1]][$match[1]] = $itemid;
				continue;
			}

			$numeric = in_array($item['value_type'], [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64]);
			$role = $numeric ? MapPorts::role($item) : null;
			$port = $role !== null ? MapPorts::portName($item) : null;

			if ($role === 'rx' || $role === 'tx') {
				$optical[$itemid] = $role;
			}

			if ($port !== null) {
				$ports[$port]['items'][$role] ??= $itemid;

				if (!isset($ports[$port]['label']) || $role === 'status') {
					$pos = strrpos($item['name'], ': ');
					$ports[$port]['label'] = $pos ? substr($item['name'], 0, $pos) : $item['name'];
				}
				continue;
			}

			$kind = isset($optical[$itemid]) ? null : self::partKind($item);

			// Na fonte de -48 V quase todo item fala de energia: fora os lidos acima, só interessa a saúde.
			if ($power && $kind !== 'health') {
				$kind = null;
			}

			if ($kind !== null && count($parts) < self::MAX_PARTS) {
				$parts[$itemid] = $kind;
			}

			if (!$numeric && count($texts) < 40
					&& preg_match('/(model|hardware|descr|version|product|entphysical|modelo|sysname)/i', $item['key_'].' '.$item['name'])) {
				$texts[$itemid] = true;
			}
		}

		$ports = array_filter($ports, static fn(array $port): bool => (bool) array_intersect_key($port['items'], ['status' => 1, 'in' => 1, 'out' => 1]));
		uksort($ports, 'strnatcasecmp');

		// Potência com índice diferente do da porta: procura o nome da porta no nome do item.
		foreach ($ports as $name => &$port) {
			foreach ($optical as $itemid => $role) {
				if (!isset($port['items'][$role]) && !ctype_digit((string) $name)
						&& preg_match('~(?<![\w/.-])'.preg_quote((string) $name, '~').'(?![\w/.-])~i', $items[$itemid]['name'])) {
					$port['items'][$role] = $itemid;
				}
			}
		}
		unset($port);

		$triggers = $this->loadTriggers($hostid);
		$problems = self::problemsByItem($triggers);
		$used = $parts + $battery + $power + $texts + array_intersect_key($problems, $items);
		foreach (array_merge($cards, array_values($pons)) as $itemids) {
			$used += array_fill_keys($itemids, true);
		}
		foreach ($ports as $port) {
			$used += array_fill_keys($port['items'], true);
		}

		$values = $used
			? API::Item()->get(['output' => ['itemid', 'lastvalue', 'lastclock'], 'itemids' => array_keys($used), 'preservekeys' => true])
			: [];
		$values = array_filter($values, static fn(array $value): bool => $value['lastclock'] > 0);

		$clocks = array_column(array_intersect_key($values, $optical), 'lastclock');
		$seen = $clocks ? max($clocks) - self::MODULE_GONE : 0;
		$result = [];
		foreach ($ports as $name => $port) {
			$state = ['port' => (string) $name, 'label' => $port['label'], 'physical' => MapPorts::physical($port['label'])] + self::portState($port['items'], $items, $values, $problems);

			// Módulo óptico no lugar: a potência dele continua sendo lida junto com a dos outros.
			$state['module'] = (bool) array_filter(array_intersect_key($port['items'], ['rx' => 1, 'tx' => 1]),
				static fn($itemid): bool => ($values[$itemid]['lastclock'] ?? 0) > $seen
			);

			if (isset($pons[$name])) {
				$state = self::ponState($pons[$name], $items, $values, $problems) + $state;
				$state['problems'] = array_values(array_column(array_merge($state['problems'], $state['more']), null, 'name'));
				unset($state['more']);
			}

			$result[] = $state;
		}

		$boards = self::boards($cards, $items, $values);

		$list = [];
		foreach ($parts as $itemid => $kind) {
			$list[] = self::reading($itemid, $items, $values, $problems) + ['kind' => $kind];
		}
		foreach (array_intersect_key($cards, $boards) as $slot => $itemids) {
			foreach ($itemids as $itemid) {
				$list[] = self::reading($itemid, $items, $values, $problems) + ['kind' => 'card', 'slot' => $slot];
			}
		}
		usort($list, static fn(array $a, array $b): int => strnatcasecmp($a['name'], $b['name']));
		// 0: nunca houve queda. Quem já leu devolve o consumo no pedido, para não procurar de novo.
		$sent = $this->getInput('load', '');
		$load = !$battery ? null : (is_numeric($sent) && $sent >= 0 && $sent <= 1000 ? (float) $sent : round(self::usualLoad($battery, $items) ?? 0, 2));
		$list = array_merge(self::batteryState($battery, $items, $values, $problems, $load), self::powerState($power, $items, $values, $problems), $list);

		// O modelo costuma estar no inventário ou na descrição do sistema.
		$about = array_values(array_filter((array) $hosts[0]['inventory'], 'is_string'));
		if ($battery) {
			// Ela não informa o modelo por SNMP: quem diz são os itens dos templates da R311.
			$about[] = 'ZTE ZXESM R311';
		}
		if (self::isEtp4890($power, $values)) {
			$about[] = 'Huawei ETP4890';
		}
		foreach (array_keys($texts) as $itemid) {
			if (isset($values[$itemid])) {
				$about[] = mb_substr($values[$itemid]['lastvalue'], 0, 300);
			}
		}

		$this->json([
			'host_name' => $hosts[0]['name'],
			'model' => Store::getDevices()[$hostid] ?? null,
			'supply' => (object) Store::getSupply($hostid),
			'about' => implode("\n", $about),
			'ports' => $result,
			'parts' => $list,
			'boards' => array_values($boards),
			'alerts' => $this->loadAlerts($triggers, $items, $values),
			'time' => date('H:i:s')
		] + ($battery ? ['load' => $load] : []) + ($this->getInput('history', 0) ? ['history' => $this->loadHistory($hostid)] : []));
	}

	/**
	 * Itens da bateria ZTE ZXESM R311: item => leitura. Há mais de um template em uso, cada um com as suas chaves.
	 * Só vale com a saúde e a tensão de saída ou as proteções juntas: "battery.soc" sozinho pode ser de qualquer nobreak.
	 */
	public static function batteryItems(array $items): array {
		$names = [
			'status.carga' => 'charge', 'status.saude_bateria' => 'health', 'status.bateria' => 'state', 'status.corrente' => 'current',
			'status.temperatura' => 'temp', 'tensao.bateria' => 'volts', 'tensao.saida' => 'out',
			'battery.soc' => 'charge', 'battery.soh' => 'health', 'battery.status' => 'state', 'battery.current' => 'current',
			'battery.temperature' => 'temp', 'battery.voltage' => 'volts', 'battery.output_voltage' => 'out',
			'bateria.rede.presente' => 'ac', 'bateria.rede.quedas' => 'outages', 'bateria.rede.tempo' => 'outage_time', 'bateria.autonomia' => 'left'
		];
		$result = [];
		$keys = [];

		foreach ($items as $itemid => $item) {
			$key = preg_replace('/^ztesm\./', '', $item['key_']);
			$name = $names[$key] ?? (preg_match('/^(?:battery|bateria)\.(alarm|protection)\.(low_soc|(?:over|under)(?:voltage|temperature))$/', $key, $match) ? $match[1].'.'.$match[2] : null);

			if ($name !== null) {
				$result[$itemid] = $name;
				$keys[$key] = true;
			}
		}

		return isset($keys['status.saude_bateria'], $keys['tensao.saida']) || isset($keys['battery.soh'], $keys['battery.protection.undervoltage']) ? $result : [];
	}

	/** Leituras da bateria, uma por tipo e na mesma ordem. Com dois templates no host vale a mais nova; a outra vai com "twin". */
	private static function batteryState(array $battery, array $items, array $values, array $problems, ?float $usual = null): array {
		$titles = [
			'charge' => ['Carga', '%'], 'health' => ['Saúde da bateria', '%'], 'state' => ['Situação', ''], 'ac' => ['Rede elétrica', ''], 'left' => ['Autonomia', ''],
			'volts' => ['Tensão da bateria', 'V'], 'out' => ['Tensão de saída', 'V'], 'current' => ['Corrente', 'A'], 'temp' => ['Temperatura', '°C'],
			'outages' => ['Quedas de energia em 24 h', ''], 'outage_time' => ['Tempo sem energia em 24 h', ''],
			'alarm.low_soc' => ['Alarme de carga baixa', ''],
			'alarm.overvoltage' => ['Alarme de tensão alta', ''], 'alarm.undervoltage' => ['Alarme de tensão baixa', ''],
			'alarm.overtemperature' => ['Alarme de temperatura alta', ''],
			'protection.overvoltage' => ['Proteção de tensão alta', ''], 'protection.undervoltage' => ['Proteção de tensão baixa', ''],
			'protection.overtemperature' => ['Proteção de temperatura alta', '']
		];
		$result = [];

		foreach ($titles as $read => [$title, $units]) {
			$itemids = array_keys($battery, $read, true);
			usort($itemids, static fn($a, $b): int => [$values[$b]['lastclock'] ?? 0, $a] <=> [$values[$a]['lastclock'] ?? 0, $b]);

			if ($read === 'left') {
				$result = array_merge($result, self::autonomy($battery, $items, $values, $problems, $usual));
				continue;
			}

			foreach ($itemids as $i => $itemid) {
				$value = $values[$itemid]['lastvalue'] ?? null;

				if ($value !== null) {
					$number = (float) $value;
					$value = match (true) {
						$read === 'state' => ['Carregando', 'Descarregando', 'Online', 'Offline'][(int) $number] ?? (string) $value,
						$read === 'ac' => (int) $number === 0 ? 'Sem energia' : 'Com energia',
						$read === 'outage_time' => convertUnits(['value' => $value, 'units' => 's']),
						$read === 'outages' => (string) (int) $number,
						$units === '' => (int) $number === 0 ? 'Normal' : 'Em alarme',
						// Um template conta a corrente de saída como negativa e o outro, como positiva: o sentido já está na situação.
						$read === 'current' => round(abs($number), 1).' A',
						default => round($number, 1).' '.$units
					};
				}

				$result[] = ['name' => $title, 'value' => $value] + self::reading($itemid, $items, $values, $problems) + ['kind' => 'battery', 'read' => $read] + ($i ? ['twin' => true] : []);
			}
		}

		return $result;
	}

	/**
	 * Itens de uma fonte de -48 V da Huawei (controladora SMU com retificadores): item => [leitura, número]. Há dois templates em uso.
	 * O número é o do módulo ou do circuito; 0 é do conjunto.
	 */
	public static function powerItems(array $items): array {
		$names = [
			'huawei.ac.phase.a.voltage' => 'ac', 'huawei.ac.input.breaker.status' => 'ac_state', 'huawei.ac.availability.24h' => 'ac_day',
			'huawei.dc.voltage' => 'dc', 'huawei.dc.current' => 'amps', 'huawei.dc.power' => 'watts',
			'huawei.battery.charge.status' => 'cells', 'huawei.battery.runtime.estimated' => 'hold',
			'huawei.rectifier.count' => 'count', 'huawei.rectifier.group.capacity' => 'capacity', 'huawei.rectifier.group.load' => 'load', 'huawei.rectifier.group.load.n1' => 'load_n1',
			'huawei.monitor.status' => 'smu', 'huawei.monitor.software' => 'version', 'huawei.site.alarm.status' => 'site', 'huawei.alarms.active.count' => 'alarms',
			'system.ac' => 'ac', 'system.dc' => 'dc', 'system.corrente.dc' => 'amps', 'system.retificadores' => 'count'
		];
		$module = ['status' => 'state', 'current' => 'amps', 'power' => 'watts', 'temperature' => 'temp', 'ac.voltage' => 'ac', 'voltage' => 'dc', 'efficiency' => 'efficiency', 'serial' => 'serial', 'rated.current' => 'rated'];
		$result = [];
		$keys = [];
		$modules = [];

		foreach ($items as $itemid => $item) {
			$key = $item['key_'];

			if (isset($names[$key])) {
				$result[$itemid] = [$names[$key], 0];
				$keys[$key] = true;
			}
			elseif (preg_match('/^huawei\.rectifier\.([a-z.]+)\[(\d+)\]$/', $key, $match) && isset($module[$match[1]])) {
				// O índice do SNMP não segue a ordem dos módulos: o número está no nome, como "Rectifier2".
				$modules[$itemid] = ['rectifier.'.$module[$match[1]], preg_match('/Rectifier\s*(\d+)/i', $item['name'], $found) ? (int) $found[1] : 0, (int) $match[2]];
			}
			elseif (preg_match('/^huawei\.battery\.string\.soc\[(\d+)\]$/', $key, $match)) {
				$result[$itemid] = ['soc', (int) $match[1]];
			}
			elseif (preg_match('/^huawei\.lvd\.status\[(\d+)\]$/', $key, $match)) {
				$result[$itemid] = ['lvd', (int) $match[1]];
			}
		}

		if (!isset($keys['huawei.rectifier.count'], $keys['huawei.dc.voltage']) && !isset($keys['system.retificadores'], $keys['system.dc'], $keys['system.ac'], $keys['system.corrente.dc'])) {
			return [];
		}

		// Sem o número no nome vale a ordem dos índices.
		$order = array_values(array_unique(array_column($modules, 2)));
		sort($order);

		foreach ($modules as $itemid => [$read, $n, $index]) {
			$result[$itemid] = [$read, $n ?: array_search($index, $order, true) + 1];
		}

		return $result;
	}

	/** Leituras da fonte de -48 V, por peça do desenho: distribuição (feed), retificadores e controladora (smu). */
	private static function powerState(array $power, array $items, array $values, array $problems): array {
		$titles = [
			'ac_state' => ['feed', 'Rede elétrica', ''], 'ac' => ['feed', 'Tensão da rede', 'V'], 'ac_day' => ['feed', 'Com energia em 24 h', '%'],
			'dc' => ['feed', 'Tensão de saída', 'V'], 'amps' => ['feed', 'Corrente de saída', 'A'], 'watts' => ['feed', 'Potência de saída', 'W'],
			'cells' => ['feed', 'Baterias', ''], 'soc' => ['feed', 'Carga da bateria', '%'], 'hold' => ['feed', 'Autonomia', ''], 'lvd' => ['feed', '', ''],
			'rectifier.state' => ['rectifier', 'estado', ''], 'rectifier.amps' => ['rectifier', 'corrente de saída', 'A'], 'rectifier.watts' => ['rectifier', 'potência de saída', 'W'],
			'rectifier.dc' => ['rectifier', 'tensão de saída', 'V'], 'rectifier.ac' => ['rectifier', 'tensão da rede', 'V'], 'rectifier.temp' => ['rectifier', 'temperatura', '°C'],
			'rectifier.efficiency' => ['rectifier', 'eficiência nominal', '%'], 'rectifier.rated' => ['rectifier', 'corrente nominal', 'A'], 'rectifier.serial' => ['rectifier', 'número de série', ''],
			'count' => ['smu', 'Retificadores instalados', ''], 'load' => ['smu', 'Uso dos retificadores', '%'], 'load_n1' => ['smu', 'Uso se um retificador parar', '%'], 'capacity' => ['smu', 'Capacidade dos retificadores', 'A'],
			'smu' => ['smu', 'Controladora', ''], 'site' => ['smu', 'Estado geral', ''], 'alarms' => ['smu', 'Alarmes na controladora', ''], 'version' => ['smu', 'Versão do software', '']
		];
		$result = [];

		foreach ($titles as $read => [$kind, $title, $units]) {
			$itemids = array_keys(array_filter($power, static fn(array $one): bool => $one[0] === $read));
			usort($itemids, static fn($a, $b): int => [$power[$a][1], $a] <=> [$power[$b][1], $b]);

			foreach ($itemids as $itemid) {
				$item = $items[$itemid];
				$n = $power[$itemid][1];
				$value = $values[$itemid]['lastvalue'] ?? null;
				$alerts = $problems[$itemid] ?? [];

				if ($value !== null) {
					$number = (float) $value;
					$value = match (true) {
						$read === 'hold' => $number > 0 ? self::hours($number) : null,
						$units === 'W' => round($number).' W',
						$units !== '' => round($number, 1).' '.$units,
						in_array($read, ['count', 'alarms']) => (string) (int) $number,
						in_array($read, ['version', 'rectifier.serial']) => mb_substr(trim($value), 0, 60),
						// 255: a controladora não sabe dizer. 254: um alarme que já acabou.
						(int) $number === 255 => null,
						(int) $number === 254 => 'Normal',
						default => mb_strtoupper(mb_substr($text = self::text($item, $value), 0, 1)).mb_substr($text, 1)
					};
				}
				// O que a controladora não informa não ocupa a lista, a não ser que tenha alerta.
				if (($value === null || $value === '') && !$alerts) {
					continue;
				}

				$name = match ($read) {
					'lvd' => trim(preg_replace('/:.*$/u', '', $item['name'])),
					'soc' => $title.(count($itemids) > 1 ? ' '.$n : ''),
					default => $kind === 'rectifier' ? 'Retificador '.$n.': '.$title : $title
				};
				$result[] = ['name' => $name, 'value' => $value] + self::reading($itemid, $items, $values, $problems) + ['kind' => $kind, 'read' => $read] + ($kind === 'rectifier' ? ['n' => $n] : []);
			}
		}

		return $result;
	}

	private static function hours(float $hours): string {
		$minutes = (int) round($hours * 60);

		return $minutes >= 60 ? intdiv($minutes, 60).' h'.($minutes % 60 ? ' '.($minutes % 60).' min' : '') : $minutes.' min';
	}

	/** A controladora não diz o modelo da fonte. A ETP4890 tem até 3 módulos de 30 A; as maiores usam módulos de 50 A. */
	private static function isEtp4890(array $power, array $values): bool {
		$now = [];

		foreach ($power as $itemid => [$read]) {
			$now[$read] ??= (float) ($values[$itemid]['lastvalue'] ?? 0);
		}

		$count = $now['count'] ?? 0;

		if ($count < 1 || $count > 3) {
			return false;
		}

		// O outro template, feito para ela, não lê a capacidade.
		return isset($now['capacity']) ? $now['capacity'] / $count >= 25 && $now['capacity'] / $count <= 35 : true;
	}

	/**
	 * Quanto tempo a bateria segura o local: a energia que ela tem dividida pelo consumo.
	 * Descarregando, vale a corrente de agora. Na rede elétrica a corrente é zero: vale o consumo das últimas quedas.
	 */
	private static function autonomy(array $battery, array $items, array $values, array $problems, ?float $usual): array {
		$now = [];
		$own = null;

		foreach ($battery as $itemid => $read) {
			$value = $values[$itemid] ?? null;

			if ($value && time() - $value['lastclock'] <= self::STALE_TRAFFIC && $value['lastclock'] > ($now[$read][1] ?? 0)) {
				$now[$read] = [(float) $value['lastvalue'], (int) $value['lastclock']];
			}
			if ($read === 'left' || ($read === 'current' && $own === null)) {
				$own = $itemid;
			}
		}

		if ($own === null || !isset($now['charge'], $now['state']) || (int) $now['state'][0] === 3) {
			return [];
		}

		$running = (int) $now['state'][0] === 1;
		$current = abs($now['current'][0] ?? 0);
		$live = $running && $current >= .5;
		$load = $live ? $current : $usual;
		$value = 'Sem estimativa';
		$note = 'sem queda para medir o consumo';

		if ($load) {
			$minutes = $now['charge'][0] / 100 * ($now['health'][0] ?? 100) / 100 * self::BATTERY_AH / $load * 60;
			// De 5 em 5 minutos quando falta muito: mais do que isso seria uma precisão que a conta não tem.
			$minutes = (int) ($minutes >= 60 ? round($minutes / 5) * 5 : floor($minutes));
			$value = $minutes >= 60 ? intdiv($minutes, 60).' h'.($minutes % 60 ? ' '.($minutes % 60).' min' : '') : $minutes.' min';
			$amps = str_replace('.', ',', (string) round($load, 1)).' A';
			$note = 'com consumo de '.$amps;
		}

		return [['name' => 'Autonomia', 'value' => $value, 'note' => $note] + self::reading($own, $items, $values, $problems) + ['kind' => 'battery', 'read' => 'left']];
	}

	/** Consumo do local em A, medido nas últimas horas em que a bateria foi usada. null se ainda não houve queda. */
	private static function usualLoad(array $battery, array $items): ?float {
		$itemids = array_keys($battery, 'current', true);
		$rows = $itemids
			? API::Trend()->get(['output' => ['itemid', 'clock', 'value_min', 'value_max'], 'itemids' => $itemids, 'time_from' => time() - self::LOAD_DAYS * SEC_PER_DAY]) ?: []
			: [];
		$hours = [];

		foreach ($rows as $row) {
			// Os templates com "battery.current" contam a saída como negativa. Nos dois, o outro sinal é a recarga.
			$amps = str_ends_with($items[$row['itemid']]['key_'], 'battery.current') ? -$row['value_min'] : (float) $row['value_max'];

			if ($amps >= .5) {
				$hours[(int) $row['clock']] = max($hours[(int) $row['clock']] ?? 0, $amps);
			}
		}

		krsort($hours);
		$loads = array_slice(array_values($hours), 0, self::LOAD_HOURS);
		sort($loads);
		$count = count($loads);

		return $count ? ($loads[intdiv($count - 1, 2)] + $loads[intdiv($count, 2)]) / 2 : null;
	}

	/**
	 * Placas que estão na OLT agora. O Zabbix guarda por dias os itens de uma placa retirada: ela é a que parou de ser lida
	 * enquanto as outras continuam. Com a OLT toda sem resposta nenhuma sai.
	 */
	private static function boards(array $cards, array $items, array $values): array {
		$clocks = [];

		foreach ($cards as $slot => $itemids) {
			if (isset($itemids['status'], $values[$itemids['status']])) {
				$clocks[$slot] = (int) $values[$itemids['status']]['lastclock'];
			}
		}

		$result = [];

		foreach ($clocks as $slot => $clock) {
			$itemids = $cards[$slot];
			$status = (int) $values[$itemids['status']]['lastvalue'];

			// 1: vazio.
			if ($status === 1 || max($clocks) - $clock > self::CARD_GONE) {
				continue;
			}

			$result[$slot] = [
				'slot' => $slot,
				'type' => preg_match('/\(([^\s)]+)/', $items[$itemids['status']]['name'], $match) ? $match[1] : '',
				// 5, 6, 10 e 14: descoberta, configuração, carga de software e economia de energia. Não é defeito.
				'state' => $status === 2 ? 'ok' : (in_array($status, [5, 6, 10, 14], true) ? 'wait' : 'down'),
				'active' => isset($itemids['mode'], $values[$itemids['mode']]) ? (int) $values[$itemids['mode']]['lastvalue'] === 1 : null
			];
		}

		ksort($result);

		return $result;
	}

	/** ONUs e módulo óptico de uma PON. */
	private static function ponState(array $itemids, array $items, array $values, array $problems): array {
		$result = ['onu' => [], 'reads' => [], 'more' => []];

		foreach ($itemids as $name => $itemid) {
			$result['more'] = array_merge($result['more'], array_values($problems[$itemid] ?? []));

			if (!isset($values[$itemid])) {
				continue;
			}
			if (str_starts_with($name, 'onu.')) {
				$result['onu'][substr($name, 4)] = (int) $values[$itemid]['lastvalue'];
			}
			else {
				$result['reads'][] = self::reading($itemid, $items, $values, []);
			}
		}

		return ['onu' => $result['onu'] ?: null] + $result;
	}

	private static function reading($itemid, array $items, array $values, array $problems): array {
		$value = $values[$itemid] ?? null;

		return [
			'itemid' => (string) $itemid,
			'name' => $items[$itemid]['name'],
			'value' => $value ? self::text($items[$itemid], $value['lastvalue']) : null,
			'age' => $value ? time() - $value['lastclock'] : null,
			'problems' => array_values($problems[$itemid] ?? [])
		];
	}

	/** Fonte, ventilador ou dado geral de saúde. */
	private static function partKind(array $item): ?string {
		$text = mb_strtolower($item['key_'].' '.$item['name']);

		// O chassi e as entradas de energia dele não são uma fonte.
		if (preg_match('/^huawei\.(frame\.(status|power)|supply\.state|onu\.\w+$)/', $item['key_'])) {
			return 'health';
		}
		// Leituras em bruto, e o que já aparece na placa ou na porta.
		if (preg_match('/^huawei\.(board|uplink)\.|\.walk$/', $item['key_'])) {
			return null;
		}

		if (preg_match('/(optical|óptic|transceiver|rx ?power|tx ?power|interface|net\.if)/u', $text)) {
			return null;
		}
		if (preg_match('/(\bfans?(?![a-z])|\bfan[a-z]*state|hwfan|ventila|ventoinha|cooler)/u', $text)) {
			return 'fan';
		}
		if (preg_match('/(\bpwr|\bpsu|power|\bfontes?\b|hwpwr)/u', $text)) {
			return 'power';
		}

		return preg_match('/(temperat|\bcpu\b|memory util|mem[oó]ria|uptime|tempo ligado)/u', $text) ? 'health' : null;
	}

	/** Triggers em alerta, da mais grave para a menos grave. */
	private function loadTriggers(string $hostid): array {
		return API::Trigger()->get([
			'output' => ['triggerid', 'description', 'priority', 'comments', 'lastchange'],
			'selectItems' => ['itemid'],
			'hostids' => $hostid,
			'filter' => ['value' => TRIGGER_VALUE_TRUE],
			'monitored' => true,
			'skipDependent' => true,
			'expandDescription' => true,
			'expandComment' => true,
			'sortfield' => 'priority',
			'sortorder' => ZBX_SORT_DOWN
		]) ?: [];
	}

	private static function problemsByItem(array $triggers): array {
		$result = [];

		foreach ($triggers as $trigger) {
			foreach ($trigger['items'] as $item) {
				$result[$item['itemid']][$trigger['triggerid']] = ['name' => $trigger['description'], 'severity' => (int) $trigger['priority']];
			}
		}

		return $result;
	}

	/** Tudo de cada alerta aberto: desde quando, o que foi medido, quem reconheceu e o que comentou. */
	private function loadAlerts(array $triggers, array $items, array $values): array {
		$triggers = array_slice($triggers, 0, self::MAX_ALERTS);
		$problems = $triggers
			? API::Problem()->get([
				'output' => ['eventid', 'objectid', 'clock', 'name', 'severity', 'acknowledged', 'opdata', 'suppressed'],
				'selectAcknowledges' => ['userid', 'clock', 'message', 'action'],
				'source' => EVENT_SOURCE_TRIGGERS,
				'object' => EVENT_OBJECT_TRIGGER,
				'objectids' => array_column($triggers, 'triggerid'),
				'sortfield' => 'eventid',
				'sortorder' => ZBX_SORT_DOWN,
				'limit' => self::MAX_ALERTS
			]) ?: []
			: [];
		$users = $this->loadUsers($problems);
		$by_trigger = [];

		foreach ($problems as $problem) {
			$by_trigger[$problem['objectid']][] = $problem;
		}

		$result = [];

		foreach ($triggers as $trigger) {
			$measured = [];

			foreach ($trigger['items'] as ['itemid' => $itemid]) {
				if (!isset($items[$itemid])) {
					continue;
				}

				$value = $values[$itemid] ?? null;
				$measured[] = [
					'itemid' => (string) $itemid,
					'name' => $items[$itemid]['name'],
					'value' => $value ? self::text($items[$itemid], $value['lastvalue']) : null,
					'age' => $value ? time() - $value['lastclock'] : null,
					'numeric' => in_array($items[$itemid]['value_type'], [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64])
				];
			}

			// Sem o registro do problema (ex.: já apagado pela limpeza) ainda dá para mostrar a trigger.
			$found = $by_trigger[$trigger['triggerid']] ?? [[
				'eventid' => null, 'clock' => $trigger['lastchange'], 'name' => $trigger['description'], 'severity' => $trigger['priority'],
				'acknowledged' => 0, 'opdata' => '', 'suppressed' => 0, 'acknowledges' => []
			]];

			foreach ($found as $problem) {
				$notes = [];

				foreach ($problem['acknowledges'] as $note) {
					$acknowledged = ((int) $note['action'] & ZBX_PROBLEM_UPDATE_ACKNOWLEDGE) !== 0;

					if ($acknowledged || $note['message'] !== '') {
						$notes[(int) $note['clock']][] = [
							'user' => $users[$note['userid']] ?? null,
							'time' => date('d/m/Y H:i', (int) $note['clock']),
							'text' => $note['message'],
							'acknowledged' => $acknowledged
						];
					}
				}
				krsort($notes);

				$result[] = [
					'eventid' => $problem['eventid'] === null ? null : (string) $problem['eventid'],
					'triggerid' => (string) $trigger['triggerid'],
					'name' => $problem['name'],
					'since' => date('d/m/Y H:i', (int) $problem['clock']),
					'age' => max(0, time() - (int) $problem['clock']),
					'acknowledged' => (int) $problem['acknowledged'] === 1,
					'suppressed' => (int) $problem['suppressed'] === 1,
					'data' => $problem['opdata'],
					'about' => trim($trigger['comments']),
					'items' => $measured,
					'notes' => array_merge(...$notes)
				] + self::severity((int) $problem['severity']);
			}
		}

		usort($result, static fn(array $a, array $b): int => [$b['severity'], $a['age']] <=> [$a['severity'], $b['age']]);

		return $result;
	}

	/** Nome e cor da gravidade como estão configurados no Zabbix. */
	public static function severity(int $severity): array {
		return [
			'severity' => $severity,
			'level' => CSeverityHelper::getName($severity),
			'color' => '#'.(CSeverityHelper::getColor($severity) ?? '97AAB3')
		];
	}

	/** O Zabbix só devolve os usuários que quem está vendo pode ver. */
	private function loadUsers(array $problems): array {
		$userids = [];

		foreach ($problems as $problem) {
			$userids += array_flip(array_column($problem['acknowledges'], 'userid'));
		}
		unset($userids[0]);

		$users = $userids
			? API::User()->get(['output' => ['userid', 'username', 'name', 'surname'], 'userids' => array_keys($userids), 'preservekeys' => true]) ?: []
			: [];

		return array_map(static fn(array $user): string => trim($user['name'].' '.$user['surname']) ?: $user['username'], $users);
	}

	/** Quantas vezes cada alerta apareceu nos últimos dias e os que já foram resolvidos. */
	private function loadHistory(string $hostid): array {
		$events = API::Event()->get([
			'output' => ['eventid', 'objectid', 'clock', 'name', 'severity', 'r_eventid'],
			'source' => EVENT_SOURCE_TRIGGERS,
			'object' => EVENT_OBJECT_TRIGGER,
			'hostids' => $hostid,
			'value' => TRIGGER_VALUE_TRUE,
			'time_from' => time() - self::HISTORY_DAYS * SEC_PER_DAY,
			'sortfield' => ['clock', 'eventid'],
			'sortorder' => ZBX_SORT_DOWN,
			'limit' => self::MAX_EVENTS
		]) ?: [];
		$closed = array_slice(array_filter($events, static fn(array $event): bool => $event['r_eventid'] != 0), 0, self::MAX_RESOLVED);
		$ends = $closed
			? API::Event()->get(['output' => ['eventid', 'clock'], 'eventids' => array_column($closed, 'r_eventid'), 'preservekeys' => true]) ?: []
			: [];
		$resolved = [];

		foreach ($closed as $event) {
			$end = isset($ends[$event['r_eventid']]) ? (int) $ends[$event['r_eventid']]['clock'] : null;
			$resolved[] = [
				'eventid' => (string) $event['eventid'],
				'triggerid' => (string) $event['objectid'],
				'name' => $event['name'],
				'since' => date('d/m/Y H:i', (int) $event['clock']),
				'until' => $end === null ? null : date('d/m/Y H:i', $end),
				'lasted' => $end === null ? null : max(0, $end - (int) $event['clock'])
			] + self::severity((int) $event['severity']);
		}

		return [
			'days' => self::HISTORY_DAYS,
			'counts' => (object) array_count_values(array_column($events, 'objectid')),
			'partial' => count($events) === self::MAX_EVENTS,
			'resolved' => $resolved
		];
	}

	private static function portState(array $itemids, array $items, array $values, array $problems): array {
		$result = ['itemids' => (object) $itemids];
		$raw = [];
		$found = [];
		$newest = 0;

		foreach ($itemids as $role => $itemid) {
			$found += $problems[$itemid] ?? [];

			if (!isset($values[$itemid])) {
				continue;
			}

			$raw[$role] = (float) $values[$itemid]['lastvalue'];
			$newest = max($newest, (int) $values[$itemid]['lastclock']);

			if ($role === 'rx' || $role === 'tx') {
				$result[$role] = number_format($raw[$role], 1, '.', '').' dBm';
			}
			elseif ($role !== 'status') {
				$result[$role] = convertUnits(['value' => $values[$itemid]['lastvalue'], 'units' => $items[$itemid]['units']]);

				// O número puro, para somar as portas. Leitura velha não entra na soma.
				if ($role !== 'speed' && time() - (int) $values[$itemid]['lastclock'] <= self::STALE_TRAFFIC) {
					$result['bps'][$role] = $raw[$role];
				}
			}
		}

		if (isset($raw['speed']) && $raw['speed'] > 0) {
			$result['util'] = round(max($raw['in'] ?? 0, $raw['out'] ?? 0) / $raw['speed'] * 100, 1);
		}

		$limit = isset($itemids['in']) || isset($itemids['out']) ? self::STALE_TRAFFIC : self::STALE_STATUS;

		if ($newest && time() - $newest > $limit) {
			$result['old'] = true;
		}

		if (!$newest || time() - $newest > $limit || (int) ($raw['status'] ?? 0) === 0) {
			$state = 'unknown';
		}
		elseif ((int) $raw['status'] === 1) {
			$state = ($result['util'] ?? 0) >= self::HIGH_UTILIZATION ? 'high' : 'ok';
		}
		else {
			$state = in_array((int) $raw['status'], [2, 6, 7], true) ? 'down' : 'unknown';
		}

		return $result + ['state' => $state, 'problems' => array_values($found)];
	}

	/** Valor como texto, já com o nome do mapa de valores (ex.: "normal"). */
	public static function text(array $item, string $value): string {
		foreach ($item['valuemap']['mappings'] ?? [] as $mapping) {
			// 0: igual. Os outros tipos (faixa, expressão) ficam com o número.
			if ((int) $mapping['type'] === 0 && $mapping['value'] === $value) {
				return $mapping['newvalue'];
			}
		}

		return in_array($item['value_type'], [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64])
			? convertUnits(['value' => $value, 'units' => $item['units']])
			: mb_substr($value, 0, 200);
	}
}
