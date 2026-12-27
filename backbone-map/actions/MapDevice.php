<?php

namespace Modules\BackboneMap\Actions;

use API;
use Modules\BackboneMap\Includes\Store;

/**
 * Tudo o que o Zabbix sabe de um equipamento para o desenho 3D: portas, fontes, ventiladores e o modelo.
 */
class MapDevice extends Base {

	private const STALE_TRAFFIC = 900;
	private const STALE_STATUS = 86400;
	private const HIGH_UTILIZATION = 80;
	private const MAX_PARTS = 200;

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['hostid' => 'required|db hosts.hostid']);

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
		$texts = [];
		$optical = [];

		foreach ($items as $itemid => $item) {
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

		$used = $parts + $texts;
		foreach ($ports as $port) {
			$used += array_fill_keys($port['items'], true);
		}

		$values = $used
			? API::Item()->get(['output' => ['itemid', 'lastvalue', 'lastclock'], 'itemids' => array_keys($used), 'preservekeys' => true])
			: [];
		$values = array_filter($values, static fn(array $value): bool => $value['lastclock'] > 0);
		$problems = $this->loadProblems($hostid);

		$result = [];
		foreach ($ports as $name => $port) {
			$result[] = ['port' => (string) $name, 'label' => $port['label']] + self::portState($port['items'], $items, $values, $problems);
		}

		$list = [];
		foreach ($parts as $itemid => $kind) {
			$value = $values[$itemid] ?? null;
			$list[] = [
				'itemid' => (string) $itemid,
				'kind' => $kind,
				'name' => $items[$itemid]['name'],
				'value' => $value ? self::text($items[$itemid], $value['lastvalue']) : null,
				'age' => $value ? time() - $value['lastclock'] : null,
				'problems' => array_values($problems[$itemid] ?? [])
			];
		}
		usort($list, static fn(array $a, array $b): int => strnatcasecmp($a['name'], $b['name']));

		// O modelo costuma estar no inventário ou na descrição do sistema.
		$about = array_values(array_filter((array) $hosts[0]['inventory'], 'is_string'));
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
			'time' => date('H:i:s')
		]);
	}

	/** Fonte, ventilador ou dado geral de saúde. */
	private static function partKind(array $item): ?string {
		$text = mb_strtolower($item['key_'].' '.$item['name']);

		if (preg_match('/(optical|óptic|transceiver|rx ?power|tx ?power|interface|net\.if)/u', $text)) {
			return null;
		}
		if (preg_match('/(\bfans?(?![a-z])|\bfan[a-z]*state|hwfan|ventila|ventoinha|cooler)/u', $text)) {
			return 'fan';
		}
		if (preg_match('/(\bpwr|\bpsu|power|\bfontes?\b|hwpwr)/u', $text)) {
			return 'power';
		}

		return preg_match('/(temperat|\bcpu\b|memory util|memória|uptime|tempo ligado)/u', $text) ? 'health' : null;
	}

	private function loadProblems(string $hostid): array {
		$triggers = API::Trigger()->get([
			'output' => ['triggerid', 'description', 'priority'],
			'selectItems' => ['itemid'],
			'hostids' => $hostid,
			'filter' => ['value' => TRIGGER_VALUE_TRUE],
			'monitored' => true,
			'skipDependent' => true,
			'expandDescription' => true
		]);
		$result = [];

		foreach ($triggers as $trigger) {
			foreach ($trigger['items'] as $item) {
				$result[$item['itemid']][$trigger['triggerid']] = ['name' => $trigger['description'], 'severity' => (int) $trigger['priority']];
			}
		}

		return $result;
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
			}
		}

		if (isset($raw['speed']) && $raw['speed'] > 0) {
			$result['util'] = round(max($raw['in'] ?? 0, $raw['out'] ?? 0) / $raw['speed'] * 100, 1);
		}

		$limit = isset($itemids['in']) || isset($itemids['out']) ? self::STALE_TRAFFIC : self::STALE_STATUS;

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
	private static function text(array $item, string $value): string {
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
