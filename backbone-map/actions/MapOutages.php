<?php

namespace Modules\BackboneMap\Actions;

use API;
use Modules\BackboneMap\Includes\Store;

/**
 * Quedas de uma rota, ou de uma entrega protegida, no período. Usa o histórico do estado das portas e, antes dele, os alertas de link do Zabbix.
 */
class MapOutages extends Base {

	private const DOWN = [2, 6, 7];
	private const MAX_ROWS = 50000;
	private const MAX_CHECKS = 200;

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['objectid' => 'id', 'groupid' => 'id', 'days' => 'required|in 7,30,90'])
			&& ($this->hasInput('objectid') || $this->hasInput('groupid'));

		if (!$ret) {
			$this->json(['error' => 'Parâmetros inválidos.']);
		}

		return $ret;
	}

	protected function doAction(): void {
		$now = time();
		$from = $now - (int) $this->getInput('days') * 86400;
		$result = $this->hasInput('groupid')
			? $this->group($this->getInput('groupid'), $from, $now)
			: $this->measure(Store::getLinks($this->getInput('objectid')), $from, $now);
		$down = 0;

		foreach ($result['outages'] as [$start, $end]) {
			$down += max(0, ($end ?? $now) - max($start, $result['since']));
		}

		$this->json(['now' => $now, 'down' => $down] + $result);
	}

	/** A entrega só cai quando todos os caminhos estão fora ao mesmo tempo, ou quando a porta do LAG cai. */
	private function group(string $groupid, int $from, int $now): array {
		$group = Store::getGroups()[$groupid] ?? ['lag' => [], 'paths' => []];
		$common = null;
		$result = ['since' => $from, 'ports' => 0, 'missing' => 0];

		foreach ($group['paths'] as $path) {
			$links = [];
			foreach ($path as $member) {
				array_push($links, ...array_values(Store::memberLinks($member, Store::getLinks($member['route']))));
			}

			$found = $this->measure($links, $from, $now);
			$result['ports'] += $found['ports'];
			$result['missing'] += $found['missing'];
			// Só dá para afirmar algo a partir de quando todos os caminhos têm dado.
			$result['since'] = $result['since'] === null || $found['since'] === null ? null : max($result['since'], $found['since']);
			$common = $common === null ? $found['outages'] : self::intersect($common, $found['outages']);
		}

		if ($common === null || $result['since'] === null) {
			return ['since' => null, 'outages' => []] + $result;
		}

		$lag = isset($group['lag']['a']['keys']['status']) || isset($group['lag']['b']['keys']['status'])
			? $this->measure([$group['lag']], $from, $now)['outages']
			: [];
		$outages = array_filter(self::merge(array_merge($common, $lag), $now),
			static fn(array $row): bool => ($row[1] ?? $now) > $result['since']
		);

		return ['outages' => array_values($outages)] + $result;
	}

	private function measure(array $links, int $from, int $now): array {
		$ends = [];
		$keys = [];

		foreach ($links as $link) {
			foreach ($link as $end) {
				$ends[] = $end['hostid'].' '.($end['keys']['status'] ?? '');

				if (isset($end['keys']['status'])) {
					$keys[$end['hostid']][$end['keys']['status']] = true;
				}
			}
		}

		$items = $this->loadItems($keys);
		$known = array_map(static fn(array $item): string => $item['hostid'].' '.$item['key_'], $items);
		$intervals = [];
		$since = null;

		foreach ($items as $item) {
			[$start, $found] = $this->loadOutages($item, $from, $now);

			if ($start !== null) {
				$since = min($since ?? $start, $start);
			}
			$intervals = array_merge($intervals, $found);
		}

		return [
			'since' => $since,
			'outages' => self::merge($intervals, $now),
			'ports' => count($items),
			// Portas sem estado do link, ou de host que o usuário não vê, ficam fora da conta.
			'missing' => count($ends) - count(array_intersect($ends, $known))
		];
	}

	/** Trechos em que as duas listas estão fora ao mesmo tempo. */
	private static function intersect(array $a, array $b): array {
		$result = [];

		foreach ($a as [$start1, $end1]) {
			foreach ($b as [$start2, $end2]) {
				$start = max($start1, $start2);
				$end = min($end1 ?? PHP_INT_MAX, $end2 ?? PHP_INT_MAX);

				if ($start < $end) {
					$result[] = [$start, $end === PHP_INT_MAX ? null : $end];
				}
			}
		}

		return $result;
	}

	private function loadItems(array $keys): array {
		if (!$keys) {
			return [];
		}

		$names = [];
		foreach ($keys as $host_keys) {
			$names += $host_keys;
		}

		$items = API::Item()->get([
			'output' => ['itemid', 'hostid', 'key_', 'value_type'],
			'selectTriggers' => ['triggerid', 'description'],
			'hostids' => array_keys($keys),
			'filter' => ['key_' => array_map('strval', array_keys($names)), 'value_type' => ITEM_VALUE_TYPE_UINT64]
		]);

		return array_values(array_filter($items, static fn(array $item): bool => isset($keys[$item['hostid']][$item['key_']])));
	}

	/** Devolve [desde quando há dado, [[início, fim ou null], ...]]. */
	private function loadOutages(array $item, int $from, int $now): array {
		$first = $this->history($item, ['time_from' => $from, 'limit' => 1]);
		$start = $first ? (int) $first[0]['clock'] : null;
		$intervals = $start !== null ? $this->fromHistory($item, $start) : [];

		// O histórico costuma durar poucos dias; os alertas ficam guardados por mais tempo.
		if ($start === null || $start - $from > 3600) {
			$events = $this->fromEvents($item, $from, $start ?? $now);

			if ($events) {
				$start = min($start ?? $now, $events[0][0]);
				$intervals = array_merge($events, $intervals);
			}
		}

		return [$start, $intervals];
	}

	private function history(array $item, array $options): array {
		return API::History()->get($options + [
			'output' => ['clock', 'value'],
			'history' => $item['value_type'],
			'itemids' => $item['itemid'],
			'sortfield' => 'clock',
			'sortorder' => ZBX_SORT_UP
		]) ?: [];
	}

	private function fromHistory(array $item, int $start): array {
		$down = array_map('intval', array_column($this->history($item, [
			'time_from' => $start, 'filter' => ['value' => self::DOWN], 'limit' => self::MAX_ROWS
		]), 'clock'));

		if (!$down) {
			return [];
		}

		$gaps = [];
		for ($i = 1, $count = count($down); $i < $count; $i++) {
			$gaps[] = $down[$i] - $down[$i - 1];
		}

		// Leituras seguidas no intervalo normal são a mesma queda; só nos intervalos maiores procura a volta no meio.
		$usual = 0;
		if (count($gaps) > 50) {
			$sorted = $gaps;
			sort($sorted);
			$usual = $sorted[intdiv(count($sorted), 2)] * 1.6;
		}

		$result = [];
		$begin = $down[0];
		$checks = 0;

		foreach ($gaps as $i => $gap) {
			if ($gap <= $usual || $checks >= self::MAX_CHECKS) {
				continue;
			}

			$checks++;
			$up = $this->history($item, [
				'time_from' => $down[$i] + 1, 'time_till' => $down[$i + 1] - 1, 'filter' => ['value' => 1], 'limit' => 1
			]);

			if ($up) {
				$result[] = [$begin, (int) $up[0]['clock']];
				$begin = $down[$i + 1];
			}
		}

		$up = $this->history($item, ['time_from' => end($down) + 1, 'filter' => ['value' => 1], 'limit' => 1]);
		$result[] = [$begin, $up ? (int) $up[0]['clock'] : null];

		return $result;
	}

	private function fromEvents(array $item, int $from, int $to): array {
		$triggerids = [];

		foreach ($item['triggers'] as $trigger) {
			if (preg_match('/(link|interface|port|porta).*(down|ca[ií]|queda|fora|indispon)|sem link/iu', $trigger['description'])) {
				$triggerids[] = $trigger['triggerid'];
			}
		}

		if (!$triggerids) {
			return [];
		}

		$events = API::Event()->get([
			'output' => ['eventid', 'clock', 'r_eventid'],
			'source' => EVENT_SOURCE_TRIGGERS,
			'object' => EVENT_OBJECT_TRIGGER,
			'objectids' => $triggerids,
			'value' => TRIGGER_VALUE_TRUE,
			'time_from' => $from,
			'time_till' => $to,
			'sortfield' => ['clock', 'eventid'],
			'sortorder' => ZBX_SORT_UP,
			'limit' => 1000
		]) ?: [];

		$ends = array_filter(array_column($events, 'r_eventid'));
		$ends = $ends
			? API::Event()->get(['output' => ['eventid', 'clock'], 'eventids' => $ends, 'preservekeys' => true])
			: [];

		return array_map(static fn(array $event): array =>
			[(int) $event['clock'], isset($ends[$event['r_eventid']]) ? (int) $ends[$event['r_eventid']]['clock'] : null], $events);
	}

	/** Une quedas das várias portas que se sobrepõem: para a rota, é uma queda só. */
	private static function merge(array $intervals, int $now): array {
		usort($intervals, static fn(array $a, array $b): int => $a[0] <=> $b[0]);
		$result = [];

		foreach ($intervals as [$start, $end]) {
			$last = count($result) - 1;

			if ($last >= 0 && $start <= ($result[$last][1] ?? $now)) {
				$result[$last][1] = $end === null || $result[$last][1] === null ? null : max($end, $result[$last][1]);
			}
			else {
				$result[] = [$start, $end];
			}
		}

		return $result;
	}
}
