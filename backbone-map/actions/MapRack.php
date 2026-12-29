<?php

namespace Modules\BackboneMap\Actions;

use API;

/**
 * Resumo do rack: tráfego somado dos equipamentos nas últimas 24 horas (traffic) e leituras dos sensores do local (sensors).
 */
class MapRack extends Base {

	private const MAX_HOSTS = 20;
	private const MAX_SENSORS = 6;
	private const MAX_READS = 3; // de cada tipo, por host
	private const FRESH = 3600;

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['traffic' => 'array_db hosts.hostid', 'sensors' => 'array_db hosts.hostid']);

		if (!$ret) {
			$this->json(['error' => 'Parâmetros inválidos.']);
		}

		return $ret;
	}

	protected function doAction(): void {
		$result = [];

		if ($this->hasInput('traffic')) {
			$result['traffic'] = $this->loadTraffic(array_slice(array_unique($this->getInput('traffic')), 0, self::MAX_HOSTS));
		}
		if ($this->hasInput('sensors')) {
			$result += $this->loadSensors(array_slice(array_unique($this->getInput('sensors')), 0, self::MAX_SENSORS));
		}

		$this->json($result);
	}

	/** Soma das portas físicas, uma linha por hora. Vem das médias por hora, que são poucas linhas. */
	private function loadTraffic(array $hostids): array {
		$to = time();
		$from = $to - SEC_PER_DAY;
		$roles = [];
		$items = $hostids
			? API::Item()->get([
				'output' => ['itemid', 'hostid', 'key_', 'name', 'units'],
				'selectTags' => ['tag', 'value'],
				'hostids' => $hostids,
				'filter' => ['status' => ITEM_STATUS_ACTIVE, 'units' => 'bps', 'value_type' => [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64]]
			]) ?: []
			: [];

		$seen = [];
		foreach ($items as $item) {
			$role = MapPorts::role($item);
			$port = $role === 'in' || $role === 'out' ? MapPorts::portName($item) : null;
			$pos = strrpos($item['name'], ': ');

			if ($port === null || isset($seen[$item['hostid']][$port][$role])
					|| !MapPorts::physical($pos ? substr($item['name'], 0, $pos) : $item['name'])) {
				continue;
			}
			$seen[$item['hostid']][$port][$role] = true;
			$roles[$item['itemid']] = $role;
		}

		$rows = $roles
			? API::Trend()->get([
				'output' => ['itemid', 'clock', 'value_avg'],
				'itemids' => array_keys($roles),
				'time_from' => $from,
				'time_till' => $to
			]) ?: []
			: [];

		return ['from' => $from, 'to' => $to] + self::sumByHour($rows, $roles, $to);
	}

	/** Hora em que faltou parte das portas fica de fora: a soma pareceria uma queda de tráfego. */
	public static function sumByHour(array $rows, array $roles, int $to): array {
		$sums = ['in' => [], 'out' => []];
		$counts = ['in' => [], 'out' => []];

		foreach ($rows as $row) {
			$role = $roles[$row['itemid']];
			$clock = (int) $row['clock'];
			$sums[$role][$clock] = ($sums[$role][$clock] ?? 0) + (float) $row['value_avg'];
			$counts[$role][$clock] = ($counts[$role][$clock] ?? 0) + 1;
		}

		$result = [];
		foreach ($sums as $role => $hours) {
			ksort($hours);
			$result[$role] = [];

			foreach ($hours as $clock => $sum) {
				if ($counts[$role][$clock] >= max($counts[$role]) * .9) {
					$sum = round($sum);
					$result[$role][] = [min($to, $clock + SEC_PER_HOUR / 2), $sum, $sum, $sum];
				}
			}
		}

		return $result;
	}

	private function loadSensors(array $hostids): array {
		$hosts = $hostids ? API::Host()->get(['output' => ['hostid', 'name'], 'hostids' => $hostids, 'preservekeys' => true]) ?: [] : [];

		if (!$hosts) {
			return ['sensors' => [], 'alerts' => []];
		}

		$items = API::Item()->get([
			'output' => ['itemid', 'hostid', 'key_', 'name', 'units', 'value_type', 'lastvalue', 'lastclock'],
			'selectValueMap' => ['mappings'],
			'hostids' => array_keys($hosts),
			'filter' => ['status' => ITEM_STATUS_ACTIVE, 'value_type' => [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64]]
		]) ?: [];
		$triggers = API::Trigger()->get([
			'output' => ['triggerid', 'description', 'priority', 'lastchange'],
			'selectItems' => ['itemid'],
			'selectHosts' => ['hostid'],
			'hostids' => array_keys($hosts),
			'filter' => ['value' => TRIGGER_VALUE_TRUE],
			'monitored' => true,
			'skipDependent' => true,
			'expandDescription' => true
		]) ?: [];

		$bad = [];
		$alerts = [];
		foreach ($triggers as $trigger) {
			$bad += array_fill_keys(array_column($trigger['items'], 'itemid'), true);
			$alerts[] = ['hostid' => (string) $trigger['hosts'][0]['hostid'], 'name' => $trigger['description'], 'age' => max(0, time() - (int) $trigger['lastchange'])]
				+ MapDevice::severity((int) $trigger['priority']);
		}

		$groups = [];
		foreach ($items as $item) {
			$kind = $item['lastclock'] > 0 ? self::kind($item) : null;

			if ($kind === null) {
				continue;
			}

			$age = time() - (int) $item['lastclock'];
			$groups[$item['hostid']][$kind][] = [
				'itemid' => (string) $item['itemid'],
				'hostid' => (string) $item['hostid'],
				'host_name' => $hosts[$item['hostid']]['name'],
				'kind' => $kind,
				'name' => $item['name'],
				'value' => MapDevice::text($item, $item['lastvalue']),
				'age' => $age,
				'old' => $age > self::FRESH,
				'bad' => isset($bad[$item['itemid']])
			];
		}

		// Na ordem em que os hosts foram escolhidos. Leitura velha só entra se não houver outra do mesmo tipo.
		$result = [];
		foreach ($hostids as $hostid) {
			foreach (['temp', 'humid', 'mains', 'volt', 'charge', 'time'] as $kind) {
				$reads = $groups[$hostid][$kind] ?? [];
				$fresh = array_filter($reads, static fn(array $read): bool => !$read['old']);
				$reads = $fresh ?: $reads;
				usort($reads, static fn(array $a, array $b): int => strnatcasecmp($a['name'], $b['name']));
				array_push($result, ...array_slice($reads, 0, self::MAX_READS));
			}
		}

		return ['sensors' => $result, 'alerts' => $alerts];
	}

	/** O que interessa de um sensor de ambiente, nobreak, retificador ou bateria. Limites e configurações ficam de fora. */
	public static function kind(array $item): ?string {
		$text = mb_strtolower($item['name'].' '.$item['key_']);
		$units = trim($item['units'], '! ');

		if (preg_match('/(limit|limiar|thresh|configur|alarm|cr[ií]tic|m[áa]xim|m[íi]nim|corte|flutua|boost|protection|prote[çc]|\bcpu\b)/u', $text)) {
			return null;
		}
		if (in_array($units, ['°C', 'ºC', 'C'], true)) {
			return 'temp';
		}
		if ($units === '%') {
			return preg_match('/(umidade|humid)/u', $text) ? 'humid'
				: (preg_match('/(\bsoc\b|state of charge|carga)/u', $text) ? 'charge' : null);
		}
		if (preg_match('/^(v|volts?|vac|vdc|vca|vcc)$/i', $units)) {
			return 'volt';
		}
		if (preg_match('/^(h|min|s)$/', $units)) {
			return preg_match('/(autonomia|backup)/u', $text) ? 'time' : null;
		}

		// Situação da energia: só com o mapa de valores dá para saber o que o número quer dizer.
		return $units === '' && !empty($item['valuemap']['mappings']) && preg_match('/(status|estado|state)/u', $text)
			&& preg_match('/(rede el[ée]trica|entrada ca\b|energia|mains|(?<![a-z])ac(?![a-z]))/u', $text) ? 'mains' : null;
	}
}
