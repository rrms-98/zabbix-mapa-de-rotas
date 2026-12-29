<?php

namespace Modules\BackboneMap\Actions;

use API;
use CSeverityHelper;
use Manager;
use Modules\BackboneMap\Includes\Store;

/**
 * Estado atual das rotas (pelas portas) e dos pontos (pelo host).
 */
class MapStatus extends Base {

	private const STALE_TRAFFIC = 900;
	private const STALE_STATUS = 86400;
	private const HIGH_UTILIZATION = 80;

	private const ORDER = ['ok' => 0, 'unknown' => 1, 'high' => 2, 'down' => 3];

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		return true;
	}

	protected function doAction(): void {
		$objects = Store::getObjects(false);
		$infos = Store::getInfos();
		$keys = [];
		$point_hosts = [];

		foreach ($objects as $object) {
			if ($object['hostid']) {
				$point_hosts[$object['hostid']] = true;
			}
			$point_hosts += array_fill_keys($infos[$object['objectid']]['hosts'] ?? [], true);
			foreach ($object['links'] as $link) {
				foreach ($link as $end) {
					foreach ($end['keys'] as $key) {
						$keys[$end['hostid']][$key] = true;
					}
				}
			}
		}

		$groups = Store::getGroups();

		foreach ($groups as $group) {
			foreach ($group['lag'] as $end) {
				foreach ($end['keys'] as $key) {
					$keys[$end['hostid']][$key] = true;
				}
			}
		}

		[$items, $values, $problems] = $this->loadItems($keys);
		$hosts = $this->loadHosts(array_keys($point_hosts));
		$result = [];

		foreach ($objects as $objectid => $object) {
			if ($object['links']) {
				$state = null;
				$links = [];

				foreach ($object['links'] as $link) {
					$ends = [];

					foreach ($link as $side => $end) {
						$ends[$side] = $this->endState($end, $items, $values, $problems);

						// Lado sem acesso conta como "sem dado": verde só quando todas as portas foram conferidas.
						$end_state = $ends[$side]['state'] === 'noaccess' ? 'unknown' : $ends[$side]['state'];

						if ($state === null || self::ORDER[$end_state] > self::ORDER[$state]) {
							$state = $end_state;
						}
					}

					$links[] = $ends;
				}

				$result[$objectid] = ['state' => $state ?? 'unknown', 'links' => $links];
			}
			elseif (!empty($infos[$objectid]['hosts'])) {
				// Vários equipamentos no mesmo ponto: vale o pior estado entre eles.
				$state = null;
				$place = [];

				foreach (array_filter([$object['hostid'], ...$infos[$objectid]['hosts']]) as $hostid) {
					$place[$hostid] = $hosts[$hostid] ?? ['state' => 'unknown', 'problems' => []];

					if ($state === null || self::ORDER[$place[$hostid]['state']] > self::ORDER[$state]) {
						$state = $place[$hostid]['state'];
					}
				}

				$result[$objectid] = ['state' => $state, 'hosts' => (object) $place];
			}
			elseif ($object['hostid']) {
				$result[$objectid] = $hosts[$object['hostid']] ?? ['state' => 'unknown', 'problems' => []];
			}
		}

		$lags = [];
		foreach ($groups as $groupid => $group) {
			$lags[$groupid] = (object) array_map(
				fn(array $end): array => $this->endState($end, $items, $values, $problems), $group['lag']
			);
		}

		$this->json(['time' => date('H:i:s'), 'status' => (object) $result, 'lags' => (object) $lags]);
	}

	private function loadItems(array $keys): array {
		if (!$keys) {
			return [[], [], []];
		}

		$all_keys = [];
		foreach ($keys as $host_keys) {
			$all_keys += $host_keys;
		}

		$found = API::Item()->get([
			'output' => ['itemid', 'hostid', 'key_', 'name', 'value_type', 'units', 'status', 'state'],
			'hostids' => array_keys($keys),
			'filter' => ['key_' => array_map('strval', array_keys($all_keys))],
			'preservekeys' => true
		]);

		$items = [];
		$used = [];

		foreach ($found as $itemid => $item) {
			if (isset($keys[$item['hostid']][$item['key_']])) {
				$items[$item['hostid']][$item['key_']] = $item;
				$used[$itemid] = $item;
			}
		}

		$values = [];
		$problems = [];

		if ($used) {
			foreach (Manager::History()->getLastValues($used, 1, self::STALE_STATUS) as $itemid => $history) {
				$values[$itemid] = $history[0];
			}

			$triggers = API::Trigger()->get([
				'output' => ['triggerid', 'description', 'priority', 'lastchange'],
				'selectItems' => ['itemid'],
				'itemids' => array_keys($used),
				'filter' => ['value' => TRIGGER_VALUE_TRUE],
				'monitored' => true,
				'skipDependent' => true,
				'expandDescription' => true
			]);

			foreach ($triggers as $trigger) {
				foreach ($trigger['items'] as $item) {
					$problems[$item['itemid']][$trigger['triggerid']] = self::problem($trigger);
				}
			}
		}

		return [$items, $values, $problems];
	}

	private function endState(array $end, array $items, array $values, array $problems): array {
		if (!isset($items[$end['hostid']])) {
			$visible = API::Host()->get(['output' => ['hostid'], 'hostids' => $end['hostid']]);

			return ['state' => $visible ? 'unknown' : 'noaccess'];
		}

		$result = ['itemids' => [], 'problems' => []];
		$raw = [];
		$newest = 0;
		$optical_alert = false;

		foreach ($end['keys'] as $role => $key) {
			if (!isset($items[$end['hostid']][$key])) {
				continue;
			}

			$itemid = $items[$end['hostid']][$key]['itemid'];
			$result['itemids'][$role] = $itemid;

			// Nome da porta no equipamento, ex. "Interface MEth0/0/1()": o vínculo pode ter só o índice SNMP.
			if (!isset($result['label']) && in_array($role, ['status', 'in', 'out'], true)) {
				$pos = strrpos($items[$end['hostid']][$key]['name'], ': ');

				if ($pos) {
					$result['label'] = substr($items[$end['hostid']][$key]['name'], 0, $pos);
				}
			}

			$result['problems'] += $problems[$itemid] ?? [];

			if ($role === 'rx' || $role === 'tx') {
				foreach ($problems[$itemid] ?? [] as $problem) {
					$optical_alert = $optical_alert || $problem['severity'] >= TRIGGER_SEVERITY_WARNING;
				}
			}

			if (isset($values[$itemid])) {
				$newest = max($newest, (int) $values[$itemid]['clock']);
				$raw[$role] = (float) $values[$itemid]['value'];

				if ($role === 'rx' || $role === 'tx') {
					$result[$role] = number_format($raw[$role], 1, '.', '').' dBm';
				}
				elseif ($role !== 'status') {
					$result[$role] = convertUnits([
						'value' => $values[$itemid]['value'],
						'units' => $items[$end['hostid']][$key]['units']
					]);
				}
			}
		}

		// Sinal abaixo do normal da rota: avisa antes de cair.
		if (isset($raw['rx'], $end['ref']) && $raw['rx'] <= $end['ref']['rx'] - $end['ref']['drop']) {
			$result['rx_loss'] = round($end['ref']['rx'] - $raw['rx'], 1);
			$optical_alert = true;
		}

		$result['problems'] = array_values($result['problems']);
		$result['bps'] = (object) array_intersect_key($raw, ['in' => true, 'out' => true, 'speed' => true]);
		$limit = isset($end['keys']['in']) || isset($end['keys']['out']) ? self::STALE_TRAFFIC : self::STALE_STATUS;

		if (isset($raw['speed']) && $raw['speed'] > 0) {
			$result['util'] = round(max($raw['in'] ?? 0, $raw['out'] ?? 0) / $raw['speed'] * 100, 1);
		}

		if (!$newest || time() - $newest > $limit) {
			$result['state'] = 'unknown';
			$result['age'] = $newest ? time() - $newest : null;
		}
		elseif (isset($raw['status']) && in_array((int) $raw['status'], [2, 6, 7], true)) {
			$result['state'] = 'down';
		}
		elseif (isset($end['keys']['status']) && (!isset($raw['status']) || (int) $raw['status'] !== 1)) {
			$result['state'] = 'unknown';
		}
		else {
			$result['state'] = ($result['util'] ?? 0) >= self::HIGH_UTILIZATION || $optical_alert ? 'high' : 'ok';
		}

		return $result;
	}

	/** Alerta com o nome e a cor da gravidade como estão configurados no Zabbix. */
	private static function problem(array $trigger): array {
		$severity = (int) $trigger['priority'];

		return [
			'name' => $trigger['description'],
			'severity' => $severity,
			'level' => CSeverityHelper::getName($severity),
			'color' => '#'.(CSeverityHelper::getColor($severity) ?? '97AAB3'),
			'age' => max(0, time() - (int) $trigger['lastchange'])
		];
	}

	private function loadHosts(array $hostids): array {
		if (!$hostids) {
			return [];
		}

		$hosts = API::Host()->get(['output' => ['hostid', 'status'], 'hostids' => $hostids, 'preservekeys' => true]);
		$result = [];

		foreach ($hosts as $hostid => $host) {
			$result[$hostid] = ['state' => $host['status'] == HOST_STATUS_MONITORED ? 'ok' : 'unknown', 'problems' => []];
		}

		$triggers = $hosts
			? API::Trigger()->get([
				'output' => ['triggerid', 'description', 'priority', 'lastchange'],
				'selectHosts' => ['hostid'],
				'hostids' => array_keys($hosts),
				'filter' => ['value' => TRIGGER_VALUE_TRUE],
				'monitored' => true,
				'skipDependent' => true,
				'expandDescription' => true,
				'sortfield' => 'priority',
				'sortorder' => ZBX_SORT_DOWN
			])
			: [];

		foreach ($triggers as $trigger) {
			foreach ($trigger['hosts'] as $host) {
				if (!isset($result[$host['hostid']])) {
					continue;
				}

				$entry = &$result[$host['hostid']];
				$entry['problems'][] = self::problem($trigger);

				if ($trigger['priority'] >= TRIGGER_SEVERITY_HIGH) {
					$entry['state'] = 'down';
				}
				elseif ($trigger['priority'] >= TRIGGER_SEVERITY_WARNING && $entry['state'] !== 'down') {
					$entry['state'] = 'high';
				}
				unset($entry);
			}
		}

		return $result;
	}
}
