<?php

namespace Modules\BackboneMap\Actions;

use API;

/**
 * Busca de hosts (search) ou portas de um host (hostid), agrupando os itens de cada interface.
 */
class MapPorts extends Base {

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['search' => 'string', 'hostid' => 'db hosts.hostid']);

		if (!$ret) {
			$this->json(['error' => 'Parâmetros inválidos.']);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->canEdit();
	}

	protected function doAction(): void {
		if ($this->hasInput('hostid')) {
			$this->json($this->getPorts($this->getInput('hostid')));

			return;
		}

		$search = $this->getInput('search', '');
		$hosts = API::Host()->get([
			'output' => ['hostid', 'name'],
			'selectInventory' => ['location_lat', 'location_lon'],
			'search' => $search !== '' ? ['name' => $search, 'host' => $search] : null,
			'searchByAny' => true,
			'sortfield' => 'name',
			'limit' => 30
		]);

		foreach ($hosts as &$host) {
			$place = [$host['inventory']['location_lat'] ?? '', $host['inventory']['location_lon'] ?? ''];
			unset($host['inventory']);

			if (is_numeric($place[0]) && is_numeric($place[1]) && abs($place[0]) <= 90 && abs($place[1]) <= 180) {
				$host['place'] = array_map('floatval', $place);
			}
		}
		unset($host);

		$this->json(['hosts' => $hosts]);
	}

	private function getPorts(string $hostid): array {
		$items = API::Item()->get([
			'output' => ['itemid', 'key_', 'name', 'units', 'value_type'],
			'selectTags' => ['tag', 'value'],
			'hostids' => $hostid,
			'filter' => ['value_type' => [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64]]
		]);

		$ports = [];
		$optical = [];

		foreach ($items as $item) {
			$role = self::role($item);

			if ($role === 'rx' || $role === 'tx') {
				$optical[] = ['role' => $role, 'key' => $item['key_'], 'name' => $item['name']];
			}

			$port = $role !== null ? self::portName($item) : null;

			if ($port === null) {
				continue;
			}

			$entry = &$ports[$port];
			$entry['keys'][$role] ??= $item['key_'];

			if (!isset($entry['label']) || $role === 'status') {
				$pos = strrpos($item['name'], ': ');
				$entry['label'] = $pos ? substr($item['name'], 0, $pos) : $item['name'];
			}
			unset($entry);
		}

		$ports = array_filter($ports, static fn(array $port): bool =>
			isset($port['keys']['status']) || isset($port['keys']['in']) || isset($port['keys']['out'])
		);
		uksort($ports, 'strnatcasecmp');

		if ($optical) {
			// Leitura atual, para sugerir a potência normal da rota.
			$values = array_column(API::Item()->get([
				'output' => ['key_', 'lastvalue', 'lastclock'],
				'hostids' => $hostid,
				'filter' => ['key_' => array_column($optical, 'key')]
			]), null, 'key_');

			foreach ($optical as &$item) {
				$value = $values[$item['key']] ?? null;
				$item['value'] = $value && $value['lastclock'] > 0 ? round((float) $value['lastvalue'], 1) : null;
			}
			unset($item);
		}

		usort($optical, static fn(array $a, array $b): int => strnatcasecmp($a['name'], $b['name']));

		$result = [];
		foreach ($ports as $name => $port) {
			// Potência com índice diferente do da porta: procura o nome da porta no nome do item.
			foreach ($optical as $item) {
				if (!isset($port['keys'][$item['role']]) && !ctype_digit((string) $name)
						&& preg_match('~(?<![\w/.-])'.preg_quote((string) $name, '~').'(?![\w/.-])~i', $item['name'])) {
					$port['keys'][$item['role']] = $item['key'];
				}
			}

			$result[] = ['port' => (string) $name, 'label' => $port['label'], 'keys' => $port['keys']];
		}

		return ['ports' => $result, 'optical' => $optical];
	}

	public static function portName(array $item): ?string {
		foreach ($item['tags'] as $tag) {
			if ($tag['tag'] === 'interface' && $tag['value'] !== '') {
				return $tag['value'];
			}
		}

		// OLT Huawei: a PON não é uma interface comum. As contagens de ONU da mesma PON não são da porta.
		if (preg_match('/^huawei\.pon\.(oper|[rt]x\.bps|sfp\.tx)\[/', $item['key_']) && preg_match('~\bPON (\d+/\d+/\d+)~', $item['name'], $match)) {
			return 'PON '.$match[1];
		}

		// Sem a etiqueta "interface": usa o índice da chave, ex. net.if.in[ifHCInOctets.48] ou net.if.in["eth0"].
		if (preg_match('/^[^\[]*(?:\bif\b|eth|port|interface)[^\[]*\[(.+)\]$/i', $item['key_'], $match)) {
			$param = trim(explode(',', $match[1])[0], '" ');

			// Huawei: ifHCInOctets.vlan.26 e ifHCOutOctets.vlan.26 são a mesma porta.
			return preg_match('/^[a-z0-9]+\.(?:vlan\.)?([0-9.]+)$/i', $param, $index) ? $index[1] : $param;
		}

		return null;
	}

	/** Porta de verdade. Agregação, VLAN, túnel e subinterface repetem o tráfego das portas físicas e não entram em soma. */
	public static function physical(string $label): bool {
		$name = trim(preg_replace('/^(interface|porta?)\s+/i', '', explode('(', $label)[0]));

		return !preg_match('/^(eth-?trunk|vlan|bridge|br[-_]|virtual|v-?eth|in-?loop|loop|lo\d*$|null|nve|tun|gre|eoip|l2tp|pptp|sstp|ovpn|ipsec|wg|wireguard|vrrp|vxlan|lag|ae\d|bond|port-?channel|po\d|agg|stack|mpls|<|ppp|onu|sup-|docker|cpu|dummy)/i', $name)
			&& !preg_match('/\.\d+$/', $name);
	}

	public static function role(array $item): ?string {
		$key = strtolower($item['key_']);
		$text = $key.' '.mb_strtolower($item['name']);

		// Na PON, o que a OLT transmite é o download dos clientes.
		if (preg_match('/^huawei\.pon\.([rt])x\.bps\[/', $key, $match)) {
			return $match[1] === 't' ? 'in' : 'out';
		}

		if (strcasecmp(ltrim($item['units'], '!'), 'dBm') == 0) {
			if (preg_match('/(limit|limiar|thresh|alarm|warn|min|max|[._](low|high)\b)/', $key)) {
				return null;
			}
			if (preg_match('/(\brx|rx\b|rxpower|receb|recep)/', $text)) {
				return 'rx';
			}

			return preg_match('/(\btx|tx\b|txpower|transm)/', $text) ? 'tx' : null;
		}

		if (preg_match('/(admin|duplex|err|disc|drop|crc|stp|lldp|iftype|broadcast|multicast|util)/', $key)) {
			return null;
		}

		if ($item['units'] === 'bps') {
			if (preg_match('/(speed|bandwidth)/', $key)) {
				return 'speed';
			}
			if (preg_match('/[._](in|rx)([\[._]|$)|inoctets/', $key)) {
				return 'in';
			}

			return preg_match('/[._](out|tx)([\[._]|$)|outoctets/', $key) ? 'out' : null;
		}

		return $item['units'] === '' && preg_match('/(status|operstate|oper)/', $key) ? 'status' : null;
	}
}
