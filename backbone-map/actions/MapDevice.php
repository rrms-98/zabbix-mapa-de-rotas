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
	private const MAX_ALERTS = 100;
	private const HISTORY_DAYS = 7;
	private const MAX_EVENTS = 500;
	private const MAX_RESOLVED = 30;

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['hostid' => 'required|db hosts.hostid', 'history' => 'in 0,1']);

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

		$triggers = $this->loadTriggers($hostid);
		$problems = self::problemsByItem($triggers);
		$used = $parts + $texts + array_intersect_key($problems, $items);
		foreach ($ports as $port) {
			$used += array_fill_keys($port['items'], true);
		}

		$values = $used
			? API::Item()->get(['output' => ['itemid', 'lastvalue', 'lastclock'], 'itemids' => array_keys($used), 'preservekeys' => true])
			: [];
		$values = array_filter($values, static fn(array $value): bool => $value['lastclock'] > 0);

		$result = [];
		foreach ($ports as $name => $port) {
			$result[] = ['port' => (string) $name, 'label' => $port['label'], 'physical' => MapPorts::physical($port['label'])] + self::portState($port['items'], $items, $values, $problems);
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
			'alerts' => $this->loadAlerts($triggers, $items, $values),
			'time' => date('H:i:s')
		] + ($this->getInput('history', 0) ? ['history' => $this->loadHistory($hostid)] : []));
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
